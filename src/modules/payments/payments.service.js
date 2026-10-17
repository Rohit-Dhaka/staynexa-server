import mongoose from "mongoose";
import Payment from "./payment.model.js";
import Booking from "../bookings/bookings.model.js";
import Bill from "../billing/billing.model.js";
import {
  BOOKING_STATUS,
  BILL_STATUS,
  PAYMENT_TYPE,
  PAYMENT_RECORD_STATUS,
} from "../../constants/status.js";
import { derivePaymentStatus } from "../bookings/bookings.service.js";
import { round2, startOfDay } from "../../utils/pricing.util.js";

const PRIVILEGED_ROLES = ["super_admin", "manager"];

const PAID_TYPES = [
  PAYMENT_TYPE.ADVANCE_BOOKING,
  PAYMENT_TYPE.ADVANCE_CHECKIN,
  PAYMENT_TYPE.PARTIAL,
  PAYMENT_TYPE.FINAL,
];

const INCOMING_TYPES = [...PAID_TYPES, PAYMENT_TYPE.SECURITY_DEPOSIT];

const ALLOWED_STATUS = {
  [PAYMENT_TYPE.ADVANCE_BOOKING]: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED],
  [PAYMENT_TYPE.ADVANCE_CHECKIN]: [
    BOOKING_STATUS.PENDING,
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.CHECKED_IN,
  ],
  [PAYMENT_TYPE.PARTIAL]: [
    BOOKING_STATUS.PENDING,
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.CHECKED_IN,
  ],
  [PAYMENT_TYPE.FINAL]: [BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.CHECKED_OUT],
  [PAYMENT_TYPE.SECURITY_DEPOSIT]: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN],
};

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

export const getPaymentTotals = async (bookingId) => {
  const rows = await Payment.aggregate([
    { $match: { booking: toObjectId(bookingId), status: PAYMENT_RECORD_STATUS.COMPLETED } },
    { $group: { _id: "$type", total: { $sum: "$amount" } } },
  ]);

  const byType = Object.fromEntries(rows.map((r) => [r._id, r.total]));
  const paid = PAID_TYPES.reduce((sum, type) => sum + (byType[type] || 0), 0);
  const refunded = byType[PAYMENT_TYPE.REFUND] || 0;
  const depositHeld =
    (byType[PAYMENT_TYPE.SECURITY_DEPOSIT] || 0) - (byType[PAYMENT_TYPE.DEPOSIT_REFUND] || 0);

  return { paid: round2(paid), refunded: round2(refunded), depositHeld: round2(depositHeld) };
};

export const recalculateBookingPayments = async (bookingId) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw fail("Booking nahi mili", 404);

  const totals = await getPaymentTotals(booking._id);

  booking.paidAmount = totals.paid;
  booking.refundedAmount = totals.refunded;
  booking.paymentStatus = derivePaymentStatus(booking.totalAmount, totals.paid, totals.refunded);

  const net = totals.paid - totals.refunded;
  if (
    booking.status === BOOKING_STATUS.PENDING &&
    booking.advanceRequired > 0 &&
    net >= booking.advanceRequired
  ) {
    booking.status = BOOKING_STATUS.CONFIRMED;
    booking.confirmedAt = new Date();
  }
  await booking.save();

  if (booking.bill) {
    const bill = await Bill.findById(booking.bill);
    if (bill) {
      bill.paidAmount = totals.paid;
      bill.refundedAmount = totals.refunded;
      if (bill.status === BILL_STATUS.FINALIZED && bill.balanceAmount <= 0) {
        bill.status = BILL_STATUS.PAID;
        bill.paidAt = new Date();
      } else if (bill.status === BILL_STATUS.PAID && bill.balanceAmount > 0) {
        bill.status = BILL_STATUS.FINALIZED;
        bill.paidAt = null;
      }
      await bill.save();
    }
  }

  return { booking, totals };
};

export const recordPayment = async (bookingId, data, user) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw fail("Booking nahi mili", 404);

  const type = data.type;
  if (!INCOMING_TYPES.includes(type)) throw fail("Payment type valid nahi hai");

  if (booking.status === BOOKING_STATUS.CANCELLED || booking.status === BOOKING_STATUS.NO_SHOW) {
    throw fail("Cancelled ya no-show booking par payment nahi li ja sakti");
  }
  if (!ALLOWED_STATUS[type].includes(booking.status)) {
    throw fail(`Booking ${booking.status.replace(/_/g, " ")} hai, is status mein ye payment type allowed nahi hai`);
  }

  const amount = round2(Number(data.amount));
  if (!amount || amount <= 0) throw fail("Amount 0 se zyada hona chahiye");

  if (type !== PAYMENT_TYPE.SECURITY_DEPOSIT) {
    const balance = round2(booking.totalAmount - booking.paidAmount + booking.refundedAmount);
    if (amount > balance) throw fail(`Pending balance sirf ₹${balance} hai`);
  }

  const payment = await Payment.create({
    booking: booking._id,
    bill: booking.bill,
    type,
    method: data.method,
    amount,
    reference: data.reference || "",
    notes: data.notes || "",
    paidAt: data.paidAt ? new Date(data.paidAt) : new Date(),
    receivedBy: user._id,
  });

  const { booking: updated, totals } = await recalculateBookingPayments(booking._id);

  return {
    payment,
    booking: {
      _id: updated._id,
      bookingNumber: updated.bookingNumber,
      status: updated.status,
      totalAmount: updated.totalAmount,
      paidAmount: updated.paidAmount,
      balanceAmount: updated.balanceAmount,
      paymentStatus: updated.paymentStatus,
    },
    depositHeld: totals.depositHeld,
  };
};

export const createRefund = async (booking, { amount, method, notes, type, reference }, user) => {
  const refundAmount = round2(Number(amount));
  if (!refundAmount || refundAmount <= 0) throw fail("Refund amount 0 se zyada hona chahiye");

  const totals = await getPaymentTotals(booking._id);

  if (type === PAYMENT_TYPE.DEPOSIT_REFUND) {
    if (refundAmount > totals.depositHeld) {
      throw fail(`Deposit mein sirf ₹${totals.depositHeld} bacha hai`);
    }
  } else if (type === PAYMENT_TYPE.REFUND) {
    const refundable = round2(totals.paid - totals.refunded);
    if (refundAmount > refundable) throw fail(`Maximum refund ₹${refundable} ho sakta hai`);
  } else {
    throw fail("Refund type valid nahi hai");
  }

  const payment = await Payment.create({
    booking: booking._id,
    bill: booking.bill,
    type,
    method,
    amount: refundAmount,
    reference: reference || "",
    notes: notes || "",
    receivedBy: user._id,
  });

  await recalculateBookingPayments(booking._id);
  return payment;
};

export const refundPayment = async (bookingId, data, user) => {
  if (!PRIVILEGED_ROLES.includes(user.role)) throw fail("Refund sirf manager ya admin de sakta hai", 403);

  const booking = await Booking.findById(bookingId);
  if (!booking) throw fail("Booking nahi mili", 404);

  const type = data.type === PAYMENT_TYPE.DEPOSIT_REFUND ? PAYMENT_TYPE.DEPOSIT_REFUND : PAYMENT_TYPE.REFUND;
  if (!data.method) throw fail("Refund method batao");

  const payment = await createRefund(
    booking,
    { amount: data.amount, method: data.method, notes: data.notes, type, reference: data.reference },
    user
  );

  const refreshed = await Booking.findById(booking._id);
  return { payment, paymentStatus: refreshed.paymentStatus, balanceAmount: refreshed.balanceAmount };
};

export const voidPayment = async (paymentId, reason, user) => {
  if (!PRIVILEGED_ROLES.includes(user.role)) throw fail("Payment void sirf manager ya admin kar sakta hai", 403);
  if (!reason || !String(reason).trim()) throw fail("Reason for Voiding (Required)");

  const payment = await Payment.findById(paymentId);
  if (!payment) throw fail("Payment nahi mili", 404);
  if (payment.status === PAYMENT_RECORD_STATUS.VOIDED) throw fail("Ye payment pehle se void hai");

  payment.status = PAYMENT_RECORD_STATUS.VOIDED;
  payment.voidedAt = new Date();
  payment.voidedBy = user._id;
  payment.voidReason = String(reason).trim();
  await payment.save();

  await recalculateBookingPayments(payment.booking);
  return payment;
};

export const getBookingPayments = async (bookingId) => {
  const booking = await Booking.findById(bookingId).select(
    "bookingNumber totalAmount paidAmount refundedAmount paymentStatus advanceRequired"
  );
  if (!booking) throw fail("Booking nahi mili", 404);

  const [payments, totals] = await Promise.all([
    Payment.find({ booking: booking._id })
      .populate("receivedBy", "name")
      .sort({ paidAt: -1 }),
    getPaymentTotals(booking._id),
  ]);

  return {
    payments,
    summary: {
      totalAmount: booking.totalAmount,
      advanceRequired: booking.advanceRequired,
      paidAmount: booking.paidAmount,
      refundedAmount: booking.refundedAmount,
      balanceAmount: booking.balanceAmount,
      depositHeld: totals.depositHeld,
      paymentStatus: booking.paymentStatus,
    },
  };
};

export const listPayments = async (query) => {
  const { booking, method, type, direction, status, from, to, page = 1, limit = 20 } = query;

  const filter = {};
  if (booking) filter.booking = booking;
  if (method) filter.method = method;
  if (type) filter.type = type;
  if (direction) filter.direction = direction;
  if (status) filter.status = status;

  if (from || to) {
    filter.paidAt = {};
    if (from) filter.paidAt.$gte = startOfDay(from);
    if (to) {
      const end = startOfDay(to);
      end.setHours(23, 59, 59, 999);
      filter.paidAt.$lte = end;
    }
  }

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate("booking", "bookingNumber guestDetails.name")
      .populate("receivedBy", "name")
      .sort({ paidAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Payment.countDocuments(filter),
  ]);

  return { items, total, page: pageNum, pages: Math.ceil(total / limitNum) || 1 };
};

export const getCollectionSummary = async ({ from, to } = {}) => {
  const start = startOfDay(from || new Date());
  const end = startOfDay(to || from || new Date());
  end.setHours(23, 59, 59, 999);

  const rows = await Payment.aggregate([
    {
      $match: {
        status: PAYMENT_RECORD_STATUS.COMPLETED,
        paidAt: { $gte: start, $lte: end },
      },
    },
    { $group: { _id: { method: "$method", direction: "$direction" }, total: { $sum: "$amount" } } },
  ]);

  const methods = {};
  let totalIn = 0;
  let totalOut = 0;

  rows.forEach(({ _id, total }) => {
    if (!methods[_id.method]) methods[_id.method] = { method: _id.method, in: 0, out: 0, net: 0 };
    if (_id.direction === "in") {
      methods[_id.method].in += total;
      totalIn += total;
    } else {
      methods[_id.method].out += total;
      totalOut += total;
    }
    methods[_id.method].net = round2(methods[_id.method].in - methods[_id.method].out);
  });

  return {
    from: start,
    to: end,
    byMethod: Object.values(methods),
    totalIn: round2(totalIn),
    totalOut: round2(totalOut),
    net: round2(totalIn - totalOut),
  };
};