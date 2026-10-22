import express from "express";

// IMPORTANT: ye line apni restaurant.routes.js se copy karo (neeche dekho)
import { protect } from "../../../middlewares/auth.middleware.js";

import {
  recordRestaurantPayment,
  getRestaurantPaymentHistory,
  getRestaurantPaymentSummary,
  createRazorpayOrder,
  verifyRazorpayPayment,
} from "./restaurantPayments.controller.js";

const router = express.Router();

// Saare routes login maangte hain.
// Guest ya staff, kaun kya kar sakta hai, ye service me check hota hai.
router.use(protect);

// Staff: manual payment (cash / upi / card) record karna
router.post("/orders/:orderId/record", recordRestaurantPayment);

// Payment history aur summary
router.get("/orders/:orderId/history", getRestaurantPaymentHistory);
router.get("/orders/:orderId/summary", getRestaurantPaymentSummary);

// Razorpay online payment
router.post("/orders/:orderId/razorpay/create", createRazorpayOrder);
router.post("/orders/:orderId/razorpay/verify", verifyRazorpayPayment);

export default router;