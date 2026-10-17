import mongoose from "mongoose";
import {
  BOOKING_STATUS,
  BOOKING_SOURCE,
  PAYMENT_STATUS,
  ID_PROOF_TYPE,
} from "../../constants/status.js";

const idProofSchema = new mongoose.Schema(
  {
    type: { type: String, enum: Object.values(ID_PROOF_TYPE) },
    number: { type: String, trim: true, maxlength: 40 },
    imageUrl: { type: String, default: "" },
    verified: { type: Boolean, default: false },
  },
  { _id: false }
);

const additionalGuestSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    age: { type: Number, min: 0, max: 120 },
    gender: { type: String, enum: ["male", "female", "other"], default: "male" },
    relation: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    isChild: { type: Boolean, default: false },
    idProof: { type: idProofSchema, default: () => ({}) },
  },
  { _id: true }
);

const extensionSchema = new mongoose.Schema(
  {
    previousCheckOut: { type: Date, required: true },
    newCheckOut: { type: Date, required: true },
    extraNights: { type: Number, default: 0 },
    extraAmount: { type: Number, default: 0 },
    reason: { type: String, trim: true, default: "" },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: true }
);

const roomChangeSchema = new mongoose.Schema(
  {
    fromRoom: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    toRoom: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    reason: { type: String, trim: true, default: "" },
    priceDifference: { type: Number, default: 0 },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: true }
);

const bookingSchema = new mongoose.Schema(
  {
    bookingNumber: { type: String, unique: true, trim: true },

    guest: { type: mongoose.Schema.Types.ObjectId, ref: "Guest", default: null },
    guestDetails: {
      name: { type: String, required: [true, "Guest name is required"], trim: true, maxlength: 100 },
      phone: { type: String, required: [true, "Guest phone is required"], trim: true, maxlength: 20 },
      email: { type: String, trim: true, lowercase: true, default: "" },
      gender: { type: String, enum: ["male", "female", "other"], default: "male" },
      address: { type: String, trim: true, default: "" },
      city: { type: String, trim: true, default: "" },
      state: { type: String, trim: true, default: "" },
      country: { type: String, trim: true, default: "India" },
      idProof: { type: idProofSchema, default: () => ({}) },
    },
    additionalGuests: { type: [additionalGuestSchema], default: [] },

    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: [true, "Room is required"] },
    roomType: { type: mongoose.Schema.Types.ObjectId, ref: "RoomType", required: true },
    roomHistory: { type: [roomChangeSchema], default: [] },

    checkIn: { type: Date, required: [true, "Check-in date is required"] },
    checkOut: { type: Date, required: [true, "Check-out date is required"] },
    openEnded: { type: Boolean, default: false },
    originalCheckOut: { type: Date },
    expectedArrivalTime: { type: String, trim: true, default: "" },
    nights: { type: Number, required: true, min: 1 },

    adults: { type: Number, required: true, min: 1, default: 1 },
    children: { type: Number, min: 0, default: 0 },

    status: { type: String, enum: Object.values(BOOKING_STATUS), default: BOOKING_STATUS.CONFIRMED },
    source: { type: String, enum: Object.values(BOOKING_SOURCE), default: BOOKING_SOURCE.WALK_IN },

    pricePerNight: { type: Number, required: true, min: 0 },
    roomCharges: { type: Number, default: 0, min: 0 },
    extraChargesAmount: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, trim: true, default: "" },
    taxPercent: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },

    advanceRequired: { type: Number, default: 0, min: 0 },
    paidAmount: { type: Number, min: 0, default: 0 },
    refundedAmount: { type: Number, min: 0, default: 0 },
    paymentStatus: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.UNPAID },

    specialRequests: { type: String, trim: true, default: "", maxlength: 500 },
    internalNotes: { type: String, trim: true, default: "", maxlength: 500 },

    holdExpiresAt: { type: Date, default: null },
    convertedAt: { type: Date, default: null },
    holdNote: { type: String, trim: true, default: "", maxlength: 200 },
    confirmedAt: { type: Date, default: null },
    checkedInAt: { type: Date, default: null },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    earlyCheckIn: {
      isEarly: { type: Boolean, default: false },
      charge: { type: Number, default: 0, min: 0 },
    },

    checkedOutAt: { type: Date, default: null },
    checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    lateCheckOut: {
      isLate: { type: Boolean, default: false },
      hours: { type: Number, default: 0, min: 0 },
      charge: { type: Number, default: 0, min: 0 },
    },
    extensions: { type: [extensionSchema], default: [] },

    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    cancelReason: { type: String, trim: true, default: "", maxlength: 300 },
    noShowAt: { type: Date, default: null },

    bill: { type: mongoose.Schema.Types.ObjectId, ref: "Bill", default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

bookingSchema.virtual("balanceAmount").get(function () {
  return Math.max(this.totalAmount - this.paidAmount + this.refundedAmount, 0);
});

bookingSchema.virtual("isAdvance").get(function () {
  if (!this.checkIn || !this.createdAt) return false;
  const created = new Date(this.createdAt);
  created.setHours(23, 59, 59, 999);
  return this.checkIn > created;
});

bookingSchema.pre("validate", function () {
  if (!this.bookingNumber) {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.bookingNumber = `BK-${stamp}${rand}`;
  }
  if (!this.originalCheckOut) this.originalCheckOut = this.checkOut;
  if (this.checkIn && this.checkOut && this.checkOut <= this.checkIn) {
    this.invalidate("checkOut", "Check-out must be after check-in");
  }
});

bookingSchema.index({ room: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ status: 1, checkIn: 1 });
bookingSchema.index({ checkOut: 1 });
bookingSchema.index({ guest: 1 });
bookingSchema.index({ "guestDetails.phone": 1 });
bookingSchema.index({ status: 1, holdExpiresAt: 1 });

const Booking = mongoose.model("Booking", bookingSchema);

export default Booking;