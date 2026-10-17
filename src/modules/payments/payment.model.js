import mongoose from "mongoose";
import {
  PAYMENT_TYPE,
  PAYMENT_METHOD,
  PAYMENT_RECORD_STATUS,
} from "../../constants/status.js";

const OUTGOING_TYPES = [PAYMENT_TYPE.REFUND, PAYMENT_TYPE.DEPOSIT_REFUND];

const paymentSchema = new mongoose.Schema(
  {
    paymentNumber: { type: String, unique: true, trim: true },

    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    bill: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", default: null },

    type: { type: String, enum: Object.values(PAYMENT_TYPE), required: true },
    direction: { type: String, enum: ["in", "out"] },
    method: { type: String, enum: Object.values(PAYMENT_METHOD), required: true },
    amount: { type: Number, required: [true, "Amount is required"], min: [1, "Amount must be greater than 0"] },

    status: {
      type: String,
      enum: Object.values(PAYMENT_RECORD_STATUS),
      default: PAYMENT_RECORD_STATUS.COMPLETED,
    },

    reference: { type: String, trim: true, default: "", maxlength: 100 },
    notes: { type: String, trim: true, default: "", maxlength: 300 },
    paidAt: { type: Date, default: Date.now },

    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, default: "", maxlength: 300 },
  },
  { timestamps: true }
);

paymentSchema.pre("validate", function () {
  if (!this.paymentNumber) {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    this.paymentNumber = `PAY-${stamp}${rand}`;
  }
  if (this.type) {
    this.direction = OUTGOING_TYPES.includes(this.type) ? "out" : "in";
  }
});

paymentSchema.index({ booking: 1, status: 1 });
paymentSchema.index({ paidAt: -1 });
paymentSchema.index({ method: 1, paidAt: -1 });

const Payment = mongoose.model("Payment", paymentSchema);

export default Payment;