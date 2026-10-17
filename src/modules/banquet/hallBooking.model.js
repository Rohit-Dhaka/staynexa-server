import mongoose from "mongoose";
import {
  BANQUET_STATUS,
  BANQUET_PAYMENT_STATUS,
  EVENT_TYPES,
  SETUP_STYLES,
  PRICING_TYPES,
  MEAL_TYPES,
  FOOD_TYPES,
  PAYMENT_TYPES,
  PAYMENT_METHODS,
} from "./banquet.constants.js";

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const paymentSchema = new mongoose.Schema(
  {
    paymentNumber: { type: String, trim: true },
    type: { type: String, enum: PAYMENT_TYPES, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amount: { type: Number, required: true, min: 1 },
    reference: { type: String, trim: true, default: "", maxlength: 100 },
    note: { type: String, trim: true, default: "", maxlength: 300 },
    paidAt: { type: Date, default: Date.now },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    isVoided: { type: Boolean, default: false },
    voidReason: { type: String, trim: true, default: "" },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: true }
);

const cateringLineSchema = new mongoose.Schema(
  {
    package: { type: mongoose.Schema.Types.ObjectId, ref: "CateringPackage", required: true },
    name: { type: String, required: true, trim: true },
    mealType: { type: String, enum: MEAL_TYPES },
    foodType: { type: String, enum: FOOD_TYPES },
    pricePerPlate: { type: Number, required: true, min: 0 },
    plates: { type: Number, required: true, min: 1 },
    amount: { type: Number, default: 0, min: 0 },
  },
  { _id: true }
);

const extraSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true, maxlength: 150 },
    quantity: { type: Number, default: 1, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
  },
  { _id: true }
);

const hallBookingSchema = new mongoose.Schema(
  {
    bookingNumber: { type: String, unique: true, trim: true },

    customer: {
      name: { type: String, required: [true, "Customer name is required"], trim: true, maxlength: 100 },
      phone: { type: String, required: [true, "Customer phone is required"], trim: true, maxlength: 20 },
      email: { type: String, trim: true, lowercase: true, default: "" },
      companyName: { type: String, trim: true, default: "", maxlength: 150 },
      address: { type: String, trim: true, default: "", maxlength: 300 },
      gstin: { type: String, trim: true, uppercase: true, default: "", maxlength: 15 },
    },

    eventType: { type: String, enum: EVENT_TYPES, required: true },
    eventName: { type: String, trim: true, default: "", maxlength: 150 },

    hall: { type: mongoose.Schema.Types.ObjectId, ref: "Hall", required: true },
    hallRate: { type: Number, default: 0, min: 0 },
    hallPricingType: { type: String, enum: PRICING_TYPES, default: "per_hour" },

    eventDate: { type: Date, required: true },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationHours: { type: Number, default: 0, min: 0 },

    expectedGuests: { type: Number, required: true, min: 1 },
    setupStyle: { type: String, enum: SETUP_STYLES, default: "banquet" },

    status: { type: String, enum: Object.values(BANQUET_STATUS), default: BANQUET_STATUS.TENTATIVE },
    holdExpiresAt: { type: Date, default: null },

    catering: { type: [cateringLineSchema], default: [] },
    extras: { type: [extraSchema], default: [] },

    hallCharge: { type: Number, default: 0, min: 0 },
    cateringCharge: { type: Number, default: 0, min: 0 },
    extrasCharge: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, trim: true, default: "", maxlength: 200 },
    taxPercent: { type: Number, default: 18, min: 0, max: 100 },
    taxAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },

    advanceRequired: { type: Number, default: 0, min: 0 },
    payments: { type: [paymentSchema], default: [] },
    paidAmount: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    paymentStatus: {
      type: String,
      enum: Object.values(BANQUET_PAYMENT_STATUS),
      default: BANQUET_PAYMENT_STATUS.UNPAID,
    },

    specialRequests: { type: String, trim: true, default: "", maxlength: 1000 },
    internalNotes: { type: String, trim: true, default: "", maxlength: 1000 },

    confirmedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    cancelReason: { type: String, trim: true, default: "", maxlength: 300 },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

hallBookingSchema.virtual("balanceAmount").get(function () {
  return Math.max(round2(this.totalAmount - this.paidAmount + this.refundedAmount), 0);
});

hallBookingSchema.methods.recalculate = function () {
  this.catering.forEach((line) => {
    line.amount = round2(line.pricePerPlate * line.plates);
  });
  this.extras.forEach((extra) => {
    extra.amount = round2(extra.unitPrice * extra.quantity);
  });

  this.cateringCharge = round2(this.catering.reduce((sum, line) => sum + line.amount, 0));
  this.extrasCharge = round2(this.extras.reduce((sum, extra) => sum + extra.amount, 0));

  const subtotal = this.hallCharge + this.cateringCharge + this.extrasCharge;
  const discount = Math.min(this.discountAmount || 0, subtotal);
  const taxable = subtotal - discount;

  this.discountAmount = round2(discount);
  this.taxAmount = round2((taxable * this.taxPercent) / 100);
  this.totalAmount = Math.round(taxable + this.taxAmount);

  let paid = 0;
  let refunded = 0;
  this.payments.forEach((payment) => {
    if (payment.isVoided) return;
    if (payment.type === "refund") refunded += payment.amount;
    else paid += payment.amount;
  });

  this.paidAmount = round2(paid);
  this.refundedAmount = round2(refunded);

  const net = paid - refunded;
  if (net <= 0) {
    this.paymentStatus =
      refunded > 0 && paid > 0 ? BANQUET_PAYMENT_STATUS.REFUNDED : BANQUET_PAYMENT_STATUS.UNPAID;
  } else if (net >= this.totalAmount) {
    this.paymentStatus = BANQUET_PAYMENT_STATUS.PAID;
  } else {
    this.paymentStatus = BANQUET_PAYMENT_STATUS.PARTIAL;
  }

  return this;
};

hallBookingSchema.pre("validate", function () {
  if (!this.bookingNumber) {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    this.bookingNumber = `BQ-${stamp}${rand}`;
  }

  this.payments.forEach((payment) => {
    if (!payment.paymentNumber) {
      const stamp = Date.now().toString(36).toUpperCase();
      const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
      payment.paymentNumber = `BQP-${stamp}${rand}`;
    }
  });

  this.recalculate();
});

hallBookingSchema.index({ hall: 1, dateKey: 1 });
hallBookingSchema.index({ status: 1, dateKey: 1 });
hallBookingSchema.index({ status: 1, holdExpiresAt: 1 });
hallBookingSchema.index({ "customer.phone": 1 });

const HallBooking = mongoose.model("HallBooking", hallBookingSchema);

export default HallBooking;