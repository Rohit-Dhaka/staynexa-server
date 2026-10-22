import mongoose from "mongoose";

const restaurantPaymentSchema = new mongoose.Schema(
  {
    restaurantOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RestaurantOrder",
      required: true,
      index: true,
    },

    guest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Guest",
      default: null,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },

    refundAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    paymentMethod: {
      type: String,
      enum: ["cash", "upi", "card", "online"],
      required: true,
    },

    paymentStatus: {
      type: String,
      enum: ["pending", "completed", "failed", "refunded"],
      default: "completed",
      index: true,
    },

    transactionReference: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },

    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },

    // Razorpay fields (online payments)
    razorpayOrderId: {
      type: String,
      trim: true,
      default: null,
    },

    razorpayPaymentId: {
      type: String,
      trim: true,
      default: null,
    },

    razorpaySignature: {
      type: String,
      trim: true,
      default: null,
      select: false,
    },

    // Online payment me null rehta hai (staff ne receive nahi kiya)
    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    paidAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Ek hi Razorpay payment do baar record na ho
restaurantPaymentSchema.index(
  { razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      razorpayPaymentId: { $type: "string" },
    },
  }
);

restaurantPaymentSchema.index({ restaurantOrder: 1, paymentStatus: 1 });

const RestaurantPayment = mongoose.model(
  "RestaurantPayment",
  restaurantPaymentSchema
);

export default RestaurantPayment;