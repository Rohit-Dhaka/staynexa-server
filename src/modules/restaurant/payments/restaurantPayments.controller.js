import * as restaurantPaymentsService from "./restaurantPayments.service.js";

/* =========================================================
   COMMON RESPONSE HANDLER
========================================================= */

const sendSuccess = (res, message, data, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    statusCode,
    message,
    data,
  });
};

const handleError = (error, next) => next(error);

/* =========================================================
   1. RECORD RESTAURANT PAYMENT (manual, staff only)
   POST /api/restaurant-payments/orders/:orderId/record
========================================================= */

export const recordRestaurantPayment = async (req, res, next) => {
  try {
    const data = await restaurantPaymentsService.recordRestaurantPayment(
      req.params.orderId,
      req.body,
      req.user
    );

    return sendSuccess(
      res,
      "Restaurant payment recorded successfully.",
      data,
      201
    );
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   2. GET ORDER PAYMENT HISTORY
   GET /api/restaurant-payments/orders/:orderId/history
========================================================= */

export const getRestaurantPaymentHistory = async (req, res, next) => {
  try {
    const data =
      await restaurantPaymentsService.getRestaurantPaymentHistory(
        req.params.orderId,
        req.user
      );

    return sendSuccess(
      res,
      "Restaurant payment history retrieved successfully.",
      data
    );
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   3. GET ORDER PAYMENT SUMMARY
   GET /api/restaurant-payments/orders/:orderId/summary
========================================================= */

export const getRestaurantPaymentSummary = async (req, res, next) => {
  try {
    // Summary dene se pehle check karo ki user is order ko dekh sakta hai.
    await restaurantPaymentsService.getAuthorizedOrder(
      req.params.orderId,
      req.user
    );

    const data = await restaurantPaymentsService.getOrderPaymentSummary(
      req.params.orderId
    );

    return sendSuccess(
      res,
      "Restaurant payment summary retrieved successfully.",
      data
    );
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   4. CREATE RAZORPAY ORDER
   POST /api/restaurant-payments/orders/:orderId/razorpay/create
========================================================= */

export const createRazorpayOrder = async (req, res, next) => {
  try {
    const data = await restaurantPaymentsService.createRazorpayPaymentOrder(
      req.params.orderId,
      req.user
    );

    return sendSuccess(
      res,
      "Razorpay order created successfully.",
      data,
      201
    );
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   5. VERIFY RAZORPAY PAYMENT
   POST /api/restaurant-payments/orders/:orderId/razorpay/verify
========================================================= */

export const verifyRazorpayPayment = async (req, res, next) => {
  try {
    const data = await restaurantPaymentsService.verifyRazorpayPayment(
      req.params.orderId,
      req.body,
      req.user
    );

    return sendSuccess(
      res,
      "Payment verified and recorded successfully.",
      data
    );
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   6. RAZORPAY WEBHOOK (public, Razorpay server isko call karta hai)
   POST /api/restaurant-payments/razorpay/webhook

   Is route par express.raw() chalna zaroori hai, kyunki
   signature raw body par check hota hai. req.body yahan Buffer hai.
========================================================= */

export const razorpayWebhook = async (req, res, next) => {
  try {
    const signature = req.get("x-razorpay-signature");

    const result = await restaurantPaymentsService.handleRazorpayWebhook(
      req.body,
      signature
    );

    // Razorpay ko hamesha jaldi 200 chahiye, warna wo dobara bhejta hai.
    return res.status(200).json({
      success: true,
      handled: result.handled,
    });
  } catch (error) {
    return handleError(error, next);
  }
};