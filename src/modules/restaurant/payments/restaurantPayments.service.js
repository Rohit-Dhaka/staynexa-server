import crypto from "node:crypto";
import mongoose from "mongoose";

import { RestaurantOrder } from "../restaurant.model.js";
import RestaurantPayment from "./restaurantPayment.model.js";

import {
  getRazorpay,
  getRazorpayKeyId,
  getRazorpayKeySecret,
  getRazorpayWebhookSecret,
} from "../../../config/razorpay.js";

const STAFF_ROLES = [
  "super_admin",
  "manager",
  "staff",
  "restaurant_staff",
];

/* =========================================================
   COMMON HELPERS
========================================================= */

const createError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const roundMoney = (amount) =>
  Math.round((Number(amount) + Number.EPSILON) * 100) / 100;

const getOrderId = (order) => String(order._id);

const isStaff = (user) => STAFF_ROLES.includes(user?.role);

const safeEqual = (first, second) => {
  const a = Buffer.from(String(first || ""));
  const b = Buffer.from(String(second || ""));

  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Received money = amount - refund (sirf completed payments)
const sumReceived = (payments) =>
  roundMoney(
    payments.reduce(
      (sum, payment) =>
        sum +
        Math.max(
          0,
          Number(payment.amount || 0) -
            Number(payment.refundAmount || 0)
        ),
      0
    )
  );

const buildSummary = (order) => ({
  orderId: getOrderId(order),
  orderNumber: order.orderNumber,
  totalAmount: roundMoney(order.totalAmount),
  paidAmount: roundMoney(order.paidAmount),
  balanceAmount: roundMoney(order.balanceAmount),
  paymentStatus: order.paymentStatus,
});

/* =========================================================
   ORDER ACCESS
========================================================= */

/**
 * Order load karo aur check karo ki current user access kar sakta hai.
 * Cancelled order par payment record nahi hoti.
 */
export const getAuthorizedOrder = async (orderId, user) => {
  if (!mongoose.isValidObjectId(orderId)) {
    throw createError("Invalid restaurant order ID.", 400);
  }

  const order = await RestaurantOrder.findById(orderId);

  if (!order) {
    throw createError("Restaurant order not found.", 404);
  }

  if (order.status === "cancelled") {
    throw createError(
      "Payment cannot be recorded for a cancelled order.",
      400
    );
  }

  // Staff restaurant payments manage kar sakta hai.
  if (isStaff(user)) {
    return order;
  }

  // Guest sirf apna order dekh sakta hai.
  const ownsOrder =
    order.user &&
    user?._id &&
    String(order.user) === String(user._id);

  if (!ownsOrder) {
    throw createError(
      "You are not authorized to access this order.",
      403
    );
  }

  return order;
};

/**
 * Verify ke liye access check. Cancelled order par bhi chalega,
 * kyunki paisa kat chuka ho to record hona zaroori hai.
 */
const assertOrderAccess = async (orderId, user) => {
  if (!mongoose.isValidObjectId(orderId)) {
    throw createError("Invalid restaurant order ID.", 400);
  }

  const order = await RestaurantOrder.findById(orderId);

  if (!order) {
    throw createError("Restaurant order not found.", 404);
  }

  const ownsOrder =
    order.user &&
    user?._id &&
    String(order.user) === String(user._id);

  if (!isStaff(user) && !ownsOrder) {
    throw createError(
      "You are not authorized to access this order.",
      403
    );
  }

  return order;
};

/* =========================================================
   PAYMENT SUMMARY
========================================================= */

export const getOrderPaymentSummary = async (orderId) => {
  const order = await RestaurantOrder.findById(orderId);

  if (!order) {
    throw createError("Restaurant order not found.", 404);
  }

  const payments = await RestaurantPayment.find({
    restaurantOrder: order._id,
    paymentStatus: "completed",
  }).select("amount refundAmount");

  const paidAmount = sumReceived(payments);
  const totalAmount = roundMoney(order.totalAmount);
  const balanceAmount = roundMoney(
    Math.max(0, totalAmount - paidAmount)
  );

  let paymentStatus = "unpaid";

  if (paidAmount > 0 && balanceAmount > 0) {
    paymentStatus = "partial";
  } else if (totalAmount > 0 && balanceAmount === 0) {
    paymentStatus = "paid";
  }

  return {
    orderId: getOrderId(order),
    orderNumber: order.orderNumber,
    totalAmount,
    paidAmount,
    balanceAmount,
    paymentStatus,
    payments,
  };
};

/* =========================================================
   MANUAL PAYMENT (cash / upi / card) - STAFF ONLY
========================================================= */

export const recordRestaurantPayment = async (
  orderId,
  payload,
  user
) => {
  const { amount, paymentMethod, transactionReference, notes } =
    payload;

  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw createError("Payment amount must be greater than zero.", 400);
  }

  const allowedMethods = ["cash", "upi", "card", "online"];

  if (!allowedMethods.includes(paymentMethod)) {
    throw createError("Invalid payment method.", 400);
  }

  // Sirf authorized staff paisa receive record kar sakta hai.
  if (!isStaff(user)) {
    throw createError(
      "Only restaurant staff can record received payments.",
      403
    );
  }

  const session = await mongoose.startSession();

  let createdPayment;
  let summary;

  try {
    await session.withTransaction(async () => {
      const order = await RestaurantOrder.findById(orderId).session(
        session
      );

      if (!order) {
        throw createError("Restaurant order not found.", 404);
      }

      if (order.status === "cancelled") {
        throw createError(
          "Cannot record payment for a cancelled order.",
          400
        );
      }

      const existingPayments = await RestaurantPayment.find({
        restaurantOrder: order._id,
        paymentStatus: "completed",
      })
        .session(session)
        .select("amount refundAmount");

      const paidAmount = sumReceived(existingPayments);
      const totalAmount = roundMoney(order.totalAmount);
      const balanceAmount = roundMoney(
        Math.max(0, totalAmount - paidAmount)
      );

      if (balanceAmount <= 0) {
        throw createError("This order has already been fully paid.", 400);
      }

      if (numericAmount > balanceAmount + 0.001) {
        throw createError(
          `Payment exceeds the remaining balance of ${balanceAmount}.`,
          400
        );
      }

      const [payment] = await RestaurantPayment.create(
        [
          {
            restaurantOrder: order._id,
            guest: order.guest || null,
            user: order.user || null,
            amount: roundMoney(numericAmount),
            paymentMethod,
            paymentStatus: "completed",
            transactionReference: String(
              transactionReference || ""
            ).trim(),
            notes: String(notes || "").trim(),
            receivedBy: user._id,
            paidAt: new Date(),
          },
        ],
        { session }
      );

      const newPaidAmount = roundMoney(paidAmount + numericAmount);
      const newBalanceAmount = roundMoney(
        Math.max(0, totalAmount - newPaidAmount)
      );

      order.paidAmount = newPaidAmount;
      order.balanceAmount = newBalanceAmount;
      order.paymentStatus = newBalanceAmount === 0 ? "paid" : "partial";
      order.paymentMethod = paymentMethod;

      await order.save({ session });

      createdPayment = payment;
      summary = buildSummary(order);
    });
  } finally {
    await session.endSession();
  }

  return {
    payment: createdPayment,
    summary,
  };
};

/* =========================================================
   PAYMENT HISTORY
========================================================= */

export const getRestaurantPaymentHistory = async (orderId, user) => {
  const order = await getAuthorizedOrder(orderId, user);

  const payments = await RestaurantPayment.find({
    restaurantOrder: order._id,
  })
    .sort({ createdAt: -1 })
    .populate("receivedBy", "name")
    .lean();

  const summary = await getOrderPaymentSummary(order._id);

  return {
    order: {
      _id: order._id,
      orderNumber: order.orderNumber,
      totalAmount: summary.totalAmount,
      paidAmount: summary.paidAmount,
      balanceAmount: summary.balanceAmount,
      paymentStatus: summary.paymentStatus,
    },
    payments,
  };
};

/* =========================================================
   RAZORPAY ONLINE PAYMENTS
========================================================= */

/**
 * Gateway se aaya hua payment save karta hai.
 * Verify API aur webhook dono yahi function use karte hain.
 * Ek razorpayPaymentId sirf ek baar record hoga (duplicate safe).
 */
const recordGatewayPayment = async ({
  orderId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  amountPaise,
}) => {
  const amount = roundMoney(Number(amountPaise) / 100);

  if (!Number.isFinite(amount) || amount <= 0) {
    throw createError("Invalid payment amount.", 400);
  }

  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const order = await RestaurantOrder.findById(orderId).session(
        session
      );

      if (!order) {
        throw createError("Restaurant order not found.", 404);
      }

      const existing = await RestaurantPayment.findOne({
        razorpayPaymentId,
      }).session(session);

      if (existing) {
        result = {
          payment: existing,
          summary: buildSummary(order),
          alreadyRecorded: true,
        };
        return;
      }

      const receivedPayments = await RestaurantPayment.find({
        restaurantOrder: order._id,
        paymentStatus: "completed",
      })
        .session(session)
        .select("amount refundAmount");

      const paidBefore = sumReceived(receivedPayments);
      const totalAmount = roundMoney(order.totalAmount);
      const newPaidAmount = roundMoney(paidBefore + amount);
      const newBalanceAmount = roundMoney(
        Math.max(0, totalAmount - newPaidAmount)
      );

      // Paisa already kat chuka hai, isliye overpayment par error nahi,
      // sirf note lagate hain taaki staff refund check kar sake.
      const isOverpaid = newPaidAmount > totalAmount + 0.001;

      const [payment] = await RestaurantPayment.create(
        [
          {
            restaurantOrder: order._id,
            guest: order.guest || null,
            user: order.user || null,
            amount,
            paymentMethod: "online",
            paymentStatus: "completed",
            transactionReference: razorpayPaymentId,
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
            notes: isOverpaid
              ? "Razorpay payment. Overpayment detected, review for refund."
              : "Razorpay online payment.",
            receivedBy: null,
            paidAt: new Date(),
          },
        ],
        { session }
      );

      order.paidAmount = newPaidAmount;
      order.balanceAmount = newBalanceAmount;
      order.paymentStatus = newBalanceAmount === 0 ? "paid" : "partial";
      order.paymentMethod = "online";

      await order.save({ session });

      result = {
        payment,
        summary: buildSummary(order),
        alreadyRecorded: false,
      };
    });
  } catch (error) {
    // Verify aur webhook ek saath aaye to unique index duplicate rokta hai.
    if (error?.code === 11000) {
      const [payment, order] = await Promise.all([
        RestaurantPayment.findOne({ razorpayPaymentId }),
        RestaurantOrder.findById(orderId),
      ]);

      return {
        payment,
        summary: buildSummary(order),
        alreadyRecorded: true,
      };
    }

    throw error;
  } finally {
    await session.endSession();
  }

  return result;
};

/**
 * Step A: Razorpay order banao (balance amount ka).
 */
export const createRazorpayPaymentOrder = async (orderId, user) => {
  const order = await getAuthorizedOrder(orderId, user);
  const summary = await getOrderPaymentSummary(order._id);

  if (summary.balanceAmount <= 0) {
    throw createError("This order has already been fully paid.", 400);
  }

  const amountPaise = Math.round(summary.balanceAmount * 100);

  const razorpayOrder = await getRazorpay().orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: String(order.orderNumber).slice(0, 40),
    notes: {
      restaurantOrderId: String(order._id),
      orderNumber: String(order.orderNumber),
    },
  });

  return {
    keyId: getRazorpayKeyId(),
    razorpayOrderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    orderId: String(order._id),
    orderNumber: order.orderNumber,
    customerName: order.customerName || "",
    customerPhone: order.customerPhone || "",
  };
};

/**
 * Step B: Checkout ke baad frontend se aaya payment verify karo.
 */
export const verifyRazorpayPayment = async (
  orderId,
  payload = {},
  user
) => {
  const razorpayOrderId = String(payload.razorpay_order_id || "");
  const razorpayPaymentId = String(payload.razorpay_payment_id || "");
  const razorpaySignature = String(payload.razorpay_signature || "");

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw createError("Incomplete payment details.", 400);
  }

  const order = await assertOrderAccess(orderId, user);

  // 1. Signature check
  const expectedSignature = crypto
    .createHmac("sha256", getRazorpayKeySecret())
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  if (!safeEqual(expectedSignature, razorpaySignature)) {
    throw createError("Payment verification failed.", 400);
  }

  const razorpay = getRazorpay();

  // 2. Razorpay order isi restaurant order ka hona chahiye
  const razorpayOrder = await razorpay.orders.fetch(razorpayOrderId);

  if (
    String(razorpayOrder.notes?.restaurantOrderId || "") !==
    String(order._id)
  ) {
    throw createError("This payment does not belong to this order.", 400);
  }

  // 3. Payment ka asli status Razorpay se lo
  let payment = await razorpay.payments.fetch(razorpayPaymentId);

  if (payment.order_id !== razorpayOrderId) {
    throw createError("Payment and order do not match.", 400);
  }

  if (payment.status === "authorized") {
    payment = await razorpay.payments.capture(
      razorpayPaymentId,
      payment.amount,
      payment.currency
    );
  }

  if (payment.status !== "captured") {
    throw createError("Payment has not been completed.", 400);
  }

  return recordGatewayPayment({
    orderId: order._id,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    amountPaise: payment.amount,
  });
};

/**
 * Step C: Razorpay webhook (backup, tab bhi chalta hai jab guest
 * payment ke baad browser band kar de).
 * rawBody Buffer hona chahiye (express.raw).
 */
export const handleRazorpayWebhook = async (rawBody, signature) => {
  if (!Buffer.isBuffer(rawBody) || !signature) {
    throw createError("Invalid webhook request.", 400);
  }

  const expectedSignature = crypto
    .createHmac("sha256", getRazorpayWebhookSecret())
    .update(rawBody)
    .digest("hex");

  if (!safeEqual(expectedSignature, signature)) {
    throw createError("Invalid webhook signature.", 400);
  }

  let event;

  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw createError("Invalid webhook payload.", 400);
  }

  if (event.event !== "payment.captured") {
    return { handled: false };
  }

  const payment = event.payload?.payment?.entity;

  if (!payment?.id || !payment?.order_id) {
    return { handled: false };
  }

  const razorpayOrder = await getRazorpay().orders.fetch(payment.order_id);
  const restaurantOrderId = razorpayOrder.notes?.restaurantOrderId;

  // Razorpay account ke dusre payments (restaurant ke alawa) ignore
  if (!restaurantOrderId || !mongoose.isValidObjectId(restaurantOrderId)) {
    return { handled: false };
  }

  await recordGatewayPayment({
    orderId: restaurantOrderId,
    razorpayOrderId: payment.order_id,
    razorpayPaymentId: payment.id,
    amountPaise: payment.amount,
  });

  return { handled: true };
};