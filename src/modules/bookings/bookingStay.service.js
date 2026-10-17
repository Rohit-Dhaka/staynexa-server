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
import { getBookingById, syncBookingTotals } from "./bookings.service.js";
import { recordPayment, createRefund, getPaymentTotals } from "../payments/payments.service.js";
import { finalizeBill } from "../billing/billFinalize.service.js";
import { isRoomAvailable, findConflictingBookings } from "../../utils/availability.util.js";
import {
  calculateNights,
  calculateTimeBasedCharge,
  getLateCheckoutHours,
  getRoomTaxPercent,
  startOfDay,
  round2,
  HOTEL_POLICY,
} from "../../utils/pricing.util.js";

const PRIVILEGED_ROLES = ["super_admin", "manager"];

const findRoomStatus = (regex) => Object.values(ROOM_STATUS).find((s) => regex.test(s));
const OCCUPIED_STATUS = findRoomStatus(/occupied/);
const CLEANING_STATUS = findRoomStatus(/cleaning|dirty/);
const NOT_READY_ROOM = /occupied|maintenance|out_of_order|cleaning|dirty/;

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const fmtDate = (d) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

const setRoomStatus = (roomId, status) =>
  status ? Room.updateOne({ _id: roomId }, { status }) : null;

const pickPayment = (input = {}) => ({
  amount: input.amount,
  method: input.method,
  reference: input.reference,
  notes: input.notes,
});

const loadCheckedIn = async (id, message) => {
  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (booking.status !== BOOKING_STATUS.CHECKED_IN) throw fail(message);
  return booking;
};

const loadDraftBill = async (booking) => {
  const bill = await Bill.findById(booking.bill);
  if (!bill) throw fail("Booking ka bill nahi mila", 404);
  if (bill.status !== BILL_STATUS.DRAFT) throw fail("Bill finalize ho chuka hai, ab changes nahi ho sakte");
  return bill;
};

const getCheckoutCharges = (booking, now, waiveLate) => {
  const today = startOfDay(now);
  const plannedOut = startOfDay(booking.checkOut);
  const overstayNights = today > plannedOut ? calculateNights(plannedOut, today) : 0;
  const effectiveCheckOut = overstayNights > 0 ? today : plannedOut;
  const lateHours = getLateCheckoutHours(now, effectiveCheckOut);
  const lateCharge = waiveLate ? 0 : calculateTimeBasedCharge(booking.pricePerNight, lateHours);

  return {
    plannedOut,
    overstayNights,
    overstayAmount: round2(overstayNights * booking.pricePerNight),
    effectiveCheckOut,
    lateHours,
    lateCharge,
  };
};

const applyCheckoutCharges = (booking, bill, charges, user) => {
  const rate = booking.pricePerNight;
  const taxPercent = getRoomTaxPercent(rate);

  if (charges.overstayNights > 0) {
    const n = charges.overstayNights;
    const label = booking.openEnded ? "Additional stay" : "Overstay";
    bill.lineItems.push({
      category: CHARGE_CATEGORY.ROOM,
      description: `${label} ${n} night${n > 1 ? "s" : ""} (${fmtDate(charges.plannedOut)} to ${fmtDate(charges.effectiveCheckOut)})`,
      quantity: n,
      unitPrice: rate,
      taxPercent,
      addedBy: user._id,
    });
    booking.extensions.push({
      previousCheckOut: booking.checkOut,
      newCheckOut: charges.effectiveCheckOut,
      extraNights: n,
      extraAmount: charges.overstayAmount,
      reason: label,
      by: user._id,
    });
    booking.checkOut = charges.effectiveCheckOut;
    booking.nights += n;
  }

  if (charges.lateCharge > 0) {
    bill.lineItems.push({
      category: CHARGE_CATEGORY.LATE_CHECKOUT,
      description: `Late check-out (${charges.lateHours} hr${charges.lateHours > 1 ? "s" : ""} after ${HOTEL_POLICY.checkOutHour}:00)`,
      quantity: 1,
      unitPrice: charges.lateCharge,
      taxPercent,
      addedBy: user._id,
    });
  }

  booking.lateCheckOut = {
    isLate: charges.lateHours > 0,
    hours: charges.lateHours,
    charge: charges.lateCharge,
  };
};

export const getCheckoutSummary = async (id, query = {}, user) => {
  const booking = await loadCheckedIn(id, "Check-out sirf checked-in booking ka hota hai");
  const bill = await loadDraftBill(booking);

  const waive = String(query.waiveLateCharge) === "true" && isPrivileged(user);
  const charges = getCheckoutCharges(booking, new Date(), waive);
  applyCheckoutCharges(booking, bill, charges, user);
  bill.recalculate();

  const totals = await getPaymentTotals(booking._id);
  const netPaid = round2(totals.paid - totals.refunded);

  return {
    bookingNumber: booking.bookingNumber,
    checkOut: charges.effectiveCheckOut,
    overstayNights: charges.overstayNights,
    lateHours: charges.lateHours,
    lateCharge: charges.lateCharge,
    lineItems: bill.lineItems.filter((i) => !i.isVoided),
    subtotal: bill.subtotal,
    discountAmount: bill.discountAmount,
    taxTotal: bill.taxTotal,
    roundOff: bill.roundOff,
    grandTotal: bill.grandTotal,
    paidAmount: netPaid,
    balanceAmount: round2(Math.max(bill.grandTotal - netPaid, 0)),
    depositHeld: totals.depositHeld,
  };
};

export const checkOutBooking = async (id, data = {}, user) => {
  const booking = await loadCheckedIn(id, "Check-out sirf checked-in booking ka hota hai");
  const bill = await loadDraftBill(booking);

  const now = new Date();
  const waiveLate = data.waiveLateCharge === true && isPrivileged(user);
  const charges = getCheckoutCharges(booking, now, waiveLate);
  applyCheckoutCharges(booking, bill, charges, user);
  bill.recalculate();

  const totals = await getPaymentTotals(booking._id);
  const balance = round2(bill.grandTotal - totals.paid + totals.refunded);
  const incoming = round2(Number(data.payment?.amount) || 0);

  if (incoming < 0) throw fail("Payment amount valid nahi hai");
  if (incoming > 0 && !data.payment?.method) throw fail("Payment method batao");
  if (incoming > balance) throw fail(`Pending balance sirf ₹${Math.max(balance, 0)} hai`);

  const remaining = round2(Math.max(balance - incoming, 0));
  const dueAllowed = isPrivileged(user) && data.allowDues === true;
  if (remaining > 0 && !dueAllowed) {
    throw fail(`₹${remaining} Payment is outstanding. Collect the payment or get the dues approved by the manager.`);
  }

  if (totals.depositHeld > 0 && !data.depositRefundMethod) {
    throw fail(`Security deposit ₹${totals.depositHeld} If you want to return the payment, select a refund method.`);
  }

  await bill.save();
  syncBookingTotals(booking, bill);
  await booking.save();

  if (incoming > 0) {
    await recordPayment(
      booking._id,
      { ...pickPayment(data.payment), type: PAYMENT_TYPE.FINAL },
      user
    );
  }

  await finalizeBill(booking.bill, user);

  if (totals.depositHeld > 0) {
    await createRefund(
      booking,
      {
        amount: totals.depositHeld,
        method: data.depositRefundMethod,
        type: PAYMENT_TYPE.DEPOSIT_REFUND,
        notes: "Security deposit returned at check-out",
      },
      user
    );
  }

  const fresh = await Booking.findById(id);
  fresh.status = BOOKING_STATUS.CHECKED_OUT;
  fresh.checkedOutAt = now;
  fresh.checkedOutBy = user._id;
  if (data.internalNotes !== undefined) fresh.internalNotes = data.internalNotes;
  await fresh.save();

  await setRoomStatus(fresh.room, CLEANING_STATUS);

  return getBookingById(fresh._id, user);
};

export const extendStay = async (id, data = {}, user) => {
  const booking = await loadCheckedIn(
    id,
    "Stay extend sirf in-house (checked-in) guest ka hota hai. Check-in se pehle booking edit karke dates badlo"
  );
  const bill = await loadDraftBill(booking);

  const newCheckOut = startOfDay(data.newCheckOut);
  if (!data.newCheckOut || Number.isNaN(newCheckOut.getTime())) throw fail("Nayi check-out date valid nahi hai");

  const current = startOfDay(booking.checkOut);
  if (newCheckOut <= current) throw fail("The new check-out date must be later than the current check-out date.");

  const extraNights = calculateNights(current, newCheckOut);

  const free = await isRoomAvailable(booking.room, current, newCheckOut, booking._id);
  if (!free) {
    const clashes = await findConflictingBookings(booking.room, current, newCheckOut, booking._id);
    const next = clashes.sort((a, b) => a.checkIn - b.checkIn)[0];
    throw fail(
      next
        ? `Ye room ${fmtDate(next.checkIn)} se booked hai. Room change karke extend karo`
        : "Ye room in dates mein available nahi hai",
      409
    );
  }

  let rate = booking.pricePerNight;
  if (isPrivileged(user) && data.pricePerNight !== undefined) rate = Number(data.pricePerNight);
  if (Number.isNaN(rate) || rate < 0) throw fail("Price valid nahi hai");

  const incoming = round2(Number(data.payment?.amount) || 0);
  if (incoming > 0 && !data.payment?.method) throw fail("Payment method batao");

  bill.lineItems.push({
    category: CHARGE_CATEGORY.ROOM,
    description: `Stay extension ${extraNights} night${extraNights > 1 ? "s" : ""} (${fmtDate(current)} to ${fmtDate(newCheckOut)})`,
    quantity: extraNights,
    unitPrice: rate,
    taxPercent: getRoomTaxPercent(rate),
    addedBy: user._id,
  });
  await bill.save();

  booking.extensions.push({
    previousCheckOut: booking.checkOut,
    newCheckOut,
    extraNights,
    extraAmount: round2(rate * extraNights),
    reason: data.reason || "",
    by: user._id,
  });
  booking.checkOut = newCheckOut;
  booking.nights += extraNights;
  syncBookingTotals(booking, bill);
  await booking.save();

  if (incoming > 0) {
    await recordPayment(
      booking._id,
      { ...pickPayment(data.payment), type: PAYMENT_TYPE.PARTIAL },
      user
    );
  }

  return getBookingById(booking._id, user);
};

export const changeRoom = async (id, data = {}, user) => {
  const booking = await loadCheckedIn(id, "Room change sirf checked-in guest ka hota hai");
  const bill = await loadDraftBill(booking);

  const reason = String(data.reason || "").trim();
  if (!reason) throw fail("Room change ka reason zaroori hai");
  if (!data.newRoom) throw fail("Naya room select karo");
  if (String(data.newRoom) === String(booking.room)) throw fail("Guest pehle se isi room mein hai");

  const today = startOfDay(new Date());
  const remainingNights = calculateNights(today, booking.checkOut);
  if (remainingNights < 1) throw fail("Guest aaj hi check-out kar raha hai, room change ki zarurat nahi");

  const newRoom = await Room.findOne({ _id: data.newRoom, isActive: true }).populate("roomType");
  if (!newRoom || !newRoom.roomType) throw fail("Naya room nahi mila", 404);

  if (NOT_READY_ROOM.test(newRoom.status) && !(isPrivileged(user) && data.overrideRoomStatus === true)) {
    throw fail(`Naya room ready nahi hai (status: ${newRoom.status})`);
  }

  const cap = (newRoom.roomType.capacity?.adults || 0) + (newRoom.roomType.capacity?.children || 0);
  if (booking.adults + booking.children > cap) {
    throw fail(`Naye room type ki capacity ${cap} guests ki hai`);
  }

  const free = await isRoomAvailable(newRoom._id, today, booking.checkOut, booking._id);
  if (!free) throw fail("Naya room baaki bachi dates mein booked hai", 409);

  const oldRate = booking.pricePerNight;
  const sameType = String(newRoom.roomType._id) === String(booking.roomType);

  let newRate = sameType ? oldRate : newRoom.roomType.basePrice;
  if (isPrivileged(user)) {
    if (data.pricePerNight !== undefined) newRate = Number(data.pricePerNight);
    else if (data.keepRate === true) newRate = oldRate;
  }
  if (Number.isNaN(newRate) || newRate < 0) throw fail("Price valid nahi hai");

  const diff = round2(newRate - oldRate);
  const oldRoom = await Room.findById(booking.room);

  if (diff > 0) {
    bill.lineItems.push({
      category: CHARGE_CATEGORY.ROOM_CHANGE,
      description: `Room change ${oldRoom?.roomNumber} to ${newRoom.roomNumber}: rate difference for ${remainingNights} night${remainingNights > 1 ? "s" : ""}`,
      quantity: remainingNights,
      unitPrice: diff,
      taxPercent: getRoomTaxPercent(newRate),
      addedBy: user._id,
    });
    await bill.save();
    booking.pricePerNight = newRate;
  }

  booking.roomHistory.push({
    fromRoom: booking.room,
    toRoom: newRoom._id,
    reason,
    priceDifference: diff > 0 ? round2(diff * remainingNights) : 0,
    by: user._id,
  });

  const oldRoomId = booking.room;
  booking.room = newRoom._id;
  booking.roomType = newRoom.roomType._id;
  syncBookingTotals(booking, bill);
  await booking.save();

  await setRoomStatus(oldRoomId, CLEANING_STATUS);
  await setRoomStatus(newRoom._id, OCCUPIED_STATUS);

  return getBookingById(booking._id, user);
};