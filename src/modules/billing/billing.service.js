import Bill from "./billing.model.js";
import Booking from "../bookings/bookings.model.js";
import Payment from "../payments/payment.model.js";
import {
  BILL_STATUS,
  BOOKING_STATUS,
  CHARGE_CATEGORY,
  PAYMENT_RECORD_STATUS,
} from "../../constants/status.js";
import { syncBookingTotals } from "../bookings/bookings.service.js";
import { getPaymentTotals } from "../payments/payments.service.js";
import { getChargeTaxPercent, startOfDay, round2 } from "../../utils/pricing.util.js";

const PRIVILEGED_ROLES = ["super_admin", "manager"];

const STAFF_CATEGORIES = [
  CHARGE_CATEGORY.FOOD,
  CHARGE_CATEGORY.LAUNDRY,
  CHARGE_CATEGORY.MINIBAR,
  CHARGE_CATEGORY.SERVICE,
  CHARGE_CATEGORY.EXTRA_BED,
  CHARGE_CATEGORY.OTHER,
];

const SAC_CODES = {
  [CHARGE_CATEGORY.ROOM]: "996311",
  [CHARGE_CATEGORY.EXTRA_BED]: "996311",
  [CHARGE_CATEGORY.EARLY_CHECKIN]: "996311",
  [CHARGE_CATEGORY.LATE_CHECKOUT]: "996311",
  [CHARGE_CATEGORY.ROOM_CHANGE]: "996311",
  [CHARGE_CATEGORY.FOOD]: "996331",
};
const DEFAULT_SAC = "9997";

const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const HOTEL_INFO = {
  name: process.env.HOTEL_NAME || "StayNexa",
  address: process.env.HOTEL_ADDRESS || "",
  phone: process.env.HOTEL_PHONE || "",
  email: process.env.HOTEL_EMAIL || "",
  gstin: process.env.HOTEL_GSTIN || "",
  state: process.env.HOTEL_STATE || "",
};

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const loadBooking = async (bookingId, user) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (user?.role === "guest" && String(booking.guest) !== String(user._id)) {
    throw fail("Booking nahi mili", 404);
  }
  return booking;
};

const loadBill = async (booking) => {
  const bill = await Bill.findById(booking.bill);
  if (!bill) throw fail("Booking ka bill nahi mila", 404);
  return bill;
};

const loadDraftBill = async (booking) => {
  const bill = await loadBill(booking);
  if (bill.status !== BILL_STATUS.DRAFT) {
    throw fail("Bill finalize ho chuka hai, ab changes nahi ho sakte");
  }
  return bill;
};

const saveBillAndSync = async (booking, bill) => {
  await bill.save();
  syncBookingTotals(booking, bill);
  await booking.save();
};

export const getBillByBooking = async (bookingId, user) => {
  const booking = await loadBooking(bookingId, user);
  const bill = await loadBill(booking);
  const totals = await getPaymentTotals(booking._id);

  return {
    ...bill.toObject(),
    depositHeld: totals.depositHeld,
    booking: {
      _id: booking._id,
      bookingNumber: booking.bookingNumber,
      status: booking.status,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      nights: booking.nights,
    },
  };
};

export const addCharge = async (bookingId, data = {}, user) => {
  const booking = await loadBooking(bookingId, user);
  if (![BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.CHECKED_IN].includes(booking.status)) {
    throw fail("Charges sirf confirmed ya checked-in booking par add ho sakte hain");
  }

  const category = data.category || CHARGE_CATEGORY.OTHER;
  if (!Object.values(CHARGE_CATEGORY).includes(category)) throw fail("Charge category valid nahi hai");
  if (!isPrivileged(user) && !STAFF_CATEGORIES.includes(category)) {
    throw fail("Ye charge category manager hi add kar sakta hai", 403);
  }

  const description = String(data.description || "").trim();
  if (!description) throw fail("Charge ka description zaroori hai");

  const quantity = Number(data.quantity ?? 1);
  const unitPrice = Number(data.unitPrice);
  if (!(quantity > 0)) throw fail("Quantity 0 se zyada honi chahiye");
  if (Number.isNaN(unitPrice) || unitPrice < 0) throw fail("Price valid nahi hai");

  let taxPercent = getChargeTaxPercent(category, booking.pricePerNight);
  if (isPrivileged(user) && data.taxPercent !== undefined) {
    taxPercent = Number(data.taxPercent);
    if (Number.isNaN(taxPercent) || taxPercent < 0 || taxPercent > 100) throw fail("Tax percent valid nahi hai");
  }

  const bill = await loadDraftBill(booking);
  bill.lineItems.push({
    category,
    description,
    quantity,
    unitPrice,
    taxPercent,
    chargedOn: data.chargedOn ? new Date(data.chargedOn) : new Date(),
    addedBy: user._id,
  });
  await saveBillAndSync(booking, bill);

  return getBillByBooking(bookingId, user);
};

export const voidCharge = async (bookingId, itemId, reason, user) => {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) throw fail("Reason for Voiding (Required)");

  const booking = await loadBooking(bookingId, user);
  const bill = await loadDraftBill(booking);

  const item = bill.lineItems.id(itemId);
  if (!item || item.isVoided) throw fail("Charge nahi mila", 404);

  if (item.category === CHARGE_CATEGORY.ROOM) {
    throw fail("Room charge dates ya price edit karke badlo, void nahi ho sakta");
  }

  if (!isPrivileged(user)) {
    const ownStaffCharge =
      STAFF_CATEGORIES.includes(item.category) && String(item.addedBy) === String(user._id);
    if (!ownStaffCharge) throw fail("Aap sirf apna add kiya hua charge void kar sakte ho", 403);
  }

  item.isVoided = true;
  item.voidReason = cleanReason;
  await saveBillAndSync(booking, bill);

  return getBillByBooking(bookingId, user);
};

export const setDiscount = async (bookingId, data = {}, user) => {
  if (!isPrivileged(user)) throw fail("Only managers or admins can apply discounts", 403);

  const amount = round2(Number(data.amount));
  if (Number.isNaN(amount) || amount < 0) throw fail("Discount amount valid nahi hai");

  const reason = String(data.reason || "").trim();
  if (amount > 0 && !reason) throw fail("Discount reason is required.");

  const booking = await loadBooking(bookingId, user);
  const bill = await loadDraftBill(booking);
  bill.recalculate();
  if (amount > bill.subtotal) throw fail(`Discount subtotal (₹${bill.subtotal}) Cannot exceed this amount`);

  bill.discountAmount = amount;
  bill.discountReason = amount > 0 ? reason : "";
  await saveBillAndSync(booking, bill);

  return getBillByBooking(bookingId, user);
};

export const updateBillTo = async (bookingId, data = {}, user) => {
  const booking = await loadBooking(bookingId, user);
  const bill = await loadDraftBill(booking);

  const gstin = data.gstin !== undefined ? String(data.gstin).trim().toUpperCase() : undefined;
  if (gstin && !GSTIN_REGEX.test(gstin)) throw fail("Invalid GSTIN format.");

  const next = { ...bill.billTo.toObject() };
  ["name", "phone", "email", "address", "companyName"].forEach((key) => {
    if (data[key] !== undefined) next[key] = String(data[key]).trim();
  });
  if (gstin !== undefined) next.gstin = gstin;

  bill.billTo = next;
  await bill.save();

  return getBillByBooking(bookingId, user);
};

export const getInvoice = async (bookingId, user) => {
  const booking = await Booking.findById(bookingId)
    .populate("room", "roomNumber")
    .populate("roomType", "name");
  if (!booking) throw fail("Booking nahi mili", 404);
  if (user?.role === "guest" && String(booking.guest) !== String(user._id)) {
    throw fail("Booking nahi mili", 404);
  }

  const bill = await Bill.findById(booking.bill);
  if (!bill) throw fail("Booking ka bill nahi mila", 404);
  if (bill.status === BILL_STATUS.VOID) throw fail("Ye bill void ho chuka hai");

  const isProforma = bill.status === BILL_STATUS.DRAFT;
  if (isProforma) bill.recalculate();

  const items = bill.lineItems
    .filter((i) => !i.isVoided)
    .map((i) => ({
      description: i.description,
      category: i.category,
      sac: SAC_CODES[i.category] || DEFAULT_SAC,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      amount: i.amount,
      taxPercent: i.taxPercent,
      taxAmount: i.taxAmount,
      chargedOn: i.chargedOn,
    }));

  const ratio = bill.subtotal > 0 ? bill.discountAmount / bill.subtotal : 0;
  const summaryMap = new Map();
  items.forEach((item) => {
    const key = `${item.sac}|${item.taxPercent}`;
    if (!summaryMap.has(key)) {
      summaryMap.set(key, { sac: item.sac, taxPercent: item.taxPercent, taxableValue: 0, totalTax: 0 });
    }
    const entry = summaryMap.get(key);
    entry.taxableValue += item.amount * (1 - ratio);
    entry.totalTax += item.taxAmount;
  });
  const taxSummary = Array.from(summaryMap.values()).map((e) => {
    const totalTax = round2(e.totalTax);
    const cgst = round2(totalTax / 2);
    return {
      sac: e.sac,
      taxPercent: e.taxPercent,
      taxableValue: round2(e.taxableValue),
      cgst,
      sgst: round2(totalTax - cgst),
      totalTax,
    };
  });

  const payments = await Payment.find({
    booking: booking._id,
    status: PAYMENT_RECORD_STATUS.COMPLETED,
    direction: "in",
    type: { $ne: "security_deposit" },
  })
    .sort({ paidAt: 1 })
    .select("paymentNumber type method amount paidAt reference");

  const totals = await getPaymentTotals(booking._id);
  const paidAmount = round2(totals.paid - totals.refunded);

  return {
    isProforma,
    hotel: HOTEL_INFO,
    invoiceNumber: bill.invoiceNumber || "",
    invoiceDate: bill.finalizedAt || new Date(),
    status: bill.status,
    booking: {
      bookingNumber: booking.bookingNumber,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      nights: booking.nights,
      adults: booking.adults,
      children: booking.children,
      room: booking.room?.roomNumber,
      roomType: booking.roomType?.name,
    },
    billTo: bill.billTo,
    items,
    taxSummary,
    totals: {
      subtotal: bill.subtotal,
      discountAmount: bill.discountAmount,
      discountReason: bill.discountReason,
      taxTotal: bill.taxTotal,
      roundOff: bill.roundOff,
      grandTotal: bill.grandTotal,
    },
    payments,
    paidAmount,
    balanceAmount: round2(Math.max(bill.grandTotal - paidAmount, 0)),
  };
};

export const listBills = async (query) => {
  const { search, status, from, to, page = 1, limit = 20 } = query;

  const filter = {};
  if (status) filter.status = status;

  if (search) {
    const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ invoiceNumber: rx }, { "billTo.name": rx }, { "billTo.phone": rx }];
  }

  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = startOfDay(from);
    if (to) {
      const end = startOfDay(to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const [items, total] = await Promise.all([
    Bill.find(filter)
      .populate("booking", "bookingNumber checkIn checkOut")
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Bill.countDocuments(filter),
  ]);

  return { items, total, page: pageNum, pages: Math.ceil(total / limitNum) || 1 };
};

export const getRevenueSummary = async ({ from, to } = {}) => {
  const start = startOfDay(from || new Date());
  const end = startOfDay(to || from || new Date());
  end.setHours(23, 59, 59, 999);

  const match = {
    status: { $in: [BILL_STATUS.FINALIZED, BILL_STATUS.PAID] },
    finalizedAt: { $gte: start, $lte: end },
  };

  const [totalsRows, categoryRows] = await Promise.all([
    Bill.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          bills: { $sum: 1 },
          subtotal: { $sum: "$subtotal" },
          discount: { $sum: "$discountAmount" },
          tax: { $sum: "$taxTotal" },
          grandTotal: { $sum: "$grandTotal" },
        },
      },
    ]),
    Bill.aggregate([
      { $match: match },
      { $unwind: "$lineItems" },
      { $match: { "lineItems.isVoided": false } },
      {
        $group: {
          _id: "$lineItems.category",
          amount: { $sum: "$lineItems.amount" },
          tax: { $sum: "$lineItems.taxAmount" },
        },
      },
      { $sort: { amount: -1 } },
    ]),
  ]);

  const t = totalsRows[0] || { bills: 0, subtotal: 0, discount: 0, tax: 0, grandTotal: 0 };

  return {
    from: start,
    to: end,
    bills: t.bills,
    subtotal: round2(t.subtotal),
    discount: round2(t.discount),
    tax: round2(t.tax),
    grandTotal: round2(t.grandTotal),
    byCategory: categoryRows.map((r) => ({
      category: r._id,
      amount: round2(r.amount),
      tax: round2(r.tax),
    })),
  };
};