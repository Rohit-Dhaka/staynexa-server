import Booking from "./bookings.model.js";
import Room from "../rooms/rooms.model.js";
import Bill from "../billing/billing.model.js";
import {
  BOOKING_STATUS,
  BILL_STATUS,
  CHARGE_CATEGORY,
  PAYMENT_TYPE,
  ROOM_STATUS,
} from "../../constants/status.js";
import {
  getBookingById,
  syncBookingTotals,
  sanitizeIdProof,
  pickAdditionalGuests,
  releaseExpiredHolds,
  HOLD_EXPIRED_REASON,
} from "./bookings.service.js";
import {
  recordPayment,
  createRefund,
  getPaymentTotals,
} from "../payments/payments.service.js";
import {
  HOTEL_POLICY,
  startOfDay,
  round2,
  getEarlyCheckInHours,
  calculateTimeBasedCharge,
  getRoomTaxPercent,
} from "../../utils/pricing.util.js";

const PRIVILEGED_ROLES = ["super_admin", "manager"];

const NOT_READY_ROOM = /occupied|maintenance|out_of_order|cleaning|dirty/;
const OCCUPIED_STATUS = Object.values(ROOM_STATUS).find((s) => /occupied/.test(s));

const REQUIRE_ID_FOR_ALL_ADULTS = true;
const NO_SHOW_CUTOFF_HOUR = 20;

export const CANCELLATION_POLICY = [
  { minHours: 48, refundPercent: 100 },
  { minHours: 24, refundPercent: 50 },
  { minHours: 0, refundPercent: 0 },
];

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const hasId = (proof) => Boolean(proof?.type && proof?.number);

const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const voidBill = async (billId, reason) => {
  if (!billId) return;
  const bill = await Bill.findById(billId);
  if (!bill || bill.status === BILL_STATUS.VOID) return;
  bill.status = BILL_STATUS.VOID;
  bill.voidedAt = new Date();
  bill.voidReason = reason;
  await bill.save();
};

const pickPayment = (input = {}) => ({
  amount: input.amount,
  method: input.method,
  reference: input.reference,
  notes: input.notes,
});

export const checkInBooking = async (id, data = {}, user) => {
  await releaseExpiredHolds();

  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);

  if (booking.status === BOOKING_STATUS.CANCELLED && booking.cancelReason === HOLD_EXPIRED_REASON) {
    throw fail("Ye hold expire ho chuka hai. Guest ke liye naya walk-in booking banao");
  }

  if (
    ![BOOKING_STATUS.HOLD, BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(booking.status)
  ) {
    throw fail(`Booking ${booking.status.replace(/_/g, " ")} hai, check-in nahi ho sakta`);
  }

  const now = new Date();
  const today = startOfDay(now);

  if (startOfDay(booking.checkIn) > today) {
    throw fail("Is booking ki check-in date aaj nahi hai. Pehle booking ki date edit karo");
  }
  if (startOfDay(booking.checkOut) <= today) {
    throw fail("Is booking ki check-out date nikal chuki hai. Pehle dates edit karo");
  }

  const current = booking.toObject();
  const incoming = data.idProof ? sanitizeIdProof(data.idProof) : null;
  const filledIncoming = incoming
    ? Object.fromEntries(Object.entries(incoming).filter(([, v]) => v))
    : {};
  const primaryProof = { ...(current.guestDetails.idProof || {}), ...filledIncoming };
  if (!hasId(primaryProof)) {
    throw fail("Check-in ke liye guest ka ID proof (type aur number) zaroori hai");
  }

  const guests = data.additionalGuests
    ? pickAdditionalGuests(data.additionalGuests)
    : current.additionalGuests;

  if (REQUIRE_ID_FOR_ALL_ADULTS) {
    const missing = guests.filter((g) => !g.isChild && !hasId(g.idProof)).map((g) => g.name);
    if (missing.length) throw fail(`In guests ka ID proof chahiye: ${missing.join(", ")}`);
  }

  const room = await Room.findById(booking.room);
  if (!room || !room.isActive) throw fail("Room nahi mila", 404);

  const canOverride = isPrivileged(user) && data.overrideRoomStatus === true;
  if (NOT_READY_ROOM.test(room.status) && !canOverride) {
    throw fail(`  The Room Is Not Ready Yet. (status: ${room.status})`);
  }

  const occupant = await Booking.exists({
    room: room._id,
    status: BOOKING_STATUS.CHECKED_IN,
    _id: { $ne: booking._id },
  });
  if (occupant) throw fail("Is room mein abhi doosra guest check-in hai", 409);

  if (booking.status === BOOKING_STATUS.HOLD) {
    booking.status = BOOKING_STATUS.CONFIRMED;
    booking.advanceRequired = 0;
    booking.holdExpiresAt = null;
    booking.convertedAt = new Date();
    booking.confirmedAt = new Date();
    await booking.save();
  }

  if (booking.status === BOOKING_STATUS.PENDING && !data.advancePayment?.amount) {
    throw fail("Booking ka advance pending hai. Check-in ke liye advance payment lo");
  }

  if (data.advancePayment?.amount) {
    await recordPayment(
      booking._id,
      { ...pickPayment(data.advancePayment), type: PAYMENT_TYPE.ADVANCE_CHECKIN },
      user
    );
  }

  const fresh = await Booking.findById(id);
  if (fresh.status !== BOOKING_STATUS.CONFIRMED) {
    throw fail(
      `Advance poora nahi hua (chahiye ₹${fresh.advanceRequired}). Baaki payment lo, phir check-in karo`
    );
  }

  const bill = await Bill.findById(fresh.bill);
  if (!bill) throw fail("Booking ka bill nahi mila", 404);

  let earlyHours = 0;
  let earlyCharge = 0;
  if (startOfDay(fresh.checkIn).getTime() === today.getTime()) {
    earlyHours = getEarlyCheckInHours(now, fresh.checkIn);
    const waive = data.waiveEarlyCharge === true && isPrivileged(user);
    if (earlyHours > 0 && !waive) {
      earlyCharge = calculateTimeBasedCharge(fresh.pricePerNight, earlyHours);
      if (earlyCharge > 0) {
        bill.lineItems.push({
          category: CHARGE_CATEGORY.EARLY_CHECKIN,
          description: `Early check-in (${earlyHours} hr${earlyHours > 1 ? "s" : ""} before ${HOTEL_POLICY.checkInHour}:00)`,
          quantity: 1,
          unitPrice: earlyCharge,
          taxPercent: getRoomTaxPercent(fresh.pricePerNight),
          addedBy: user._id,
        });
        await bill.save();
        syncBookingTotals(fresh, bill);
      }
    }
  }

  fresh.status = BOOKING_STATUS.CHECKED_IN;
  fresh.checkedInAt = now;
  fresh.checkedInBy = user._id;
  fresh.earlyCheckIn = { isEarly: earlyHours > 0, charge: earlyCharge };
  fresh.set("guestDetails.idProof", { ...primaryProof, verified: true });
  fresh.additionalGuests = guests.map((g) => ({
    ...g,
    idProof: hasId(g.idProof) ? { ...g.idProof, verified: true } : g.idProof,
  }));
  if (data.internalNotes !== undefined) fresh.internalNotes = data.internalNotes;
  await fresh.save();

  if (OCCUPIED_STATUS) {
    room.status = OCCUPIED_STATUS;
    await room.save();
  }

  if (data.securityDeposit?.amount) {
    await recordPayment(
      fresh._id,
      { ...pickPayment(data.securityDeposit), type: PAYMENT_TYPE.SECURITY_DEPOSIT },
      user
    );
  }

  return getBookingById(fresh._id, user);
};

const hoursBeforeCheckIn = (booking) => {
  const arrival = new Date(booking.checkIn);
  arrival.setHours(HOTEL_POLICY.checkInHour, 0, 0, 0);
  return (arrival - new Date()) / 3600000;
};

export const getCancellationQuote = async (id) => {
  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (
    ![BOOKING_STATUS.HOLD, BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(booking.status)
  ) {
    throw fail("Sirf hold, pending ya confirmed booking cancel ho sakti hai");
  }

  const totals = await getPaymentTotals(booking._id);
  const rawHours = hoursBeforeCheckIn(booking);
  const tier = CANCELLATION_POLICY.find((t) => Math.max(rawHours, 0) >= t.minHours);
  const netPaid = round2(totals.paid - totals.refunded);

  return {
    bookingNumber: booking.bookingNumber,
    hoursBeforeCheckIn: Math.max(Math.floor(rawHours), 0),
    refundPercent: tier.refundPercent,
    paidAmount: netPaid,
    suggestedRefund: round2((netPaid * tier.refundPercent) / 100),
    depositHeld: totals.depositHeld,
  };
};

const terminateBooking = async (booking, { status, reason, refund = {}, user }) => {
  const totals = await getPaymentTotals(booking._id);
  const netPaid = round2(totals.paid - totals.refunded);
  const refundAmount = round2(Number(refund.amount) || 0);

  if (refundAmount < 0 || refundAmount > netPaid) {
    throw fail(`Refund 0 se ₹${netPaid} ke beech hona chahiye`);
  }
  if ((refundAmount > 0 || totals.depositHeld > 0) && !refund.method) {
    throw fail("Refund method batao");
  }

  const label = status === BOOKING_STATUS.CANCELLED ? "Cancellation" : "No-show";

  if (refundAmount > 0) {
    await createRefund(
      booking,
      {
        amount: refundAmount,
        method: refund.method,
        type: PAYMENT_TYPE.REFUND,
        notes: `${label} refund`,
        reference: refund.reference,
      },
      user
    );
  }

  if (totals.depositHeld > 0) {
    await createRefund(
      booking,
      {
        amount: totals.depositHeld,
        method: refund.method,
        type: PAYMENT_TYPE.DEPOSIT_REFUND,
        notes: "Security deposit returned",
      },
      user
    );
  }

  const fresh = await Booking.findById(booking._id);
  fresh.status = status;
  fresh.cancelReason = reason;
  if (status === BOOKING_STATUS.CANCELLED) {
    fresh.cancelledAt = new Date();
    fresh.cancelledBy = user?._id || null;
  } else {
    fresh.noShowAt = new Date();
  }
  await fresh.save();

  await voidBill(fresh.bill, reason);
  return fresh;
};

export const cancelBooking = async (id, data = {}, user) => {
  const quote = await getCancellationQuote(id);
  const booking = await Booking.findById(id);

  const isHold = booking.status === BOOKING_STATUS.HOLD;
  const reason = String(data.reason || "").trim() || (isHold ? "Release Hold" : "");
  if (!reason) throw fail("Cancel karne ka reason zaroori hai");

  const customRefund = isPrivileged(user) && data.refundAmount !== undefined;
  const refundAmount = customRefund ? Number(data.refundAmount) : quote.suggestedRefund;

  await terminateBooking(booking, {
    status: BOOKING_STATUS.CANCELLED,
    reason,
    refund: { amount: refundAmount, method: data.refundMethod, reference: data.refundReference },
    user,
  });

  return getBookingById(id, user);
};

export const markNoShow = async (id, data = {}, user) => {
  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (![BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED].includes(booking.status)) {
    throw fail("Sirf pending ya confirmed booking no-show ho sakti hai");
  }

  const now = new Date();
  if (startOfDay(booking.checkIn) > startOfDay(now)) {
    throw fail("Future booking ko no-show mark nahi kar sakte");
  }

  const cutoff = new Date(booking.checkIn);
  cutoff.setHours(NO_SHOW_CUTOFF_HOUR, 0, 0, 0);
  if (now < cutoff && !isPrivileged(user)) {
    throw fail(`No-show check-in wale din raat ${NO_SHOW_CUTOFF_HOUR}:00 ke baad hi mark hota hai`);
  }

  const refundAmount = isPrivileged(user) ? Number(data.refundAmount) || 0 : 0;

  await terminateBooking(booking, {
    status: BOOKING_STATUS.NO_SHOW,
    reason: String(data.reason || "").trim() || "Guest did not arrive",
    refund: { amount: refundAmount, method: data.refundMethod, reference: data.refundReference },
    user,
  });

  return getBookingById(id, user);
};

export const expirePendingBookings = async ({ hours = 24 } = {}) => {
  const releasedHolds = await releaseExpiredHolds();
  const cutoff = new Date(Date.now() - hours * 3600000);
  const stale = await Booking.find({
    status: BOOKING_STATUS.PENDING,
    advanceRequired: { $gt: 0 },
    paidAmount: 0,
    createdAt: { $lt: cutoff },
  });

  for (const booking of stale) {
    await terminateBooking(booking, {
      status: BOOKING_STATUS.CANCELLED,
      reason: "Advance payment time par nahi aaya",
      user: null,
    });
  }
  return stale.length + releasedHolds;
};