
import mongoose from "mongoose";

const offerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 40,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    discountType: {
      type: String,
      enum: ["PERCENTAGE", "FIXED"],
      required: true,
    },

    discountValue: {
      type: Number,
      required: true,
      min: 0.01,
    },

    maxDiscount: {
      type: Number,
      min: 0,
      default: null,
    },

    minBookingAmount: {
      type: Number,
      min: 0,
      default: 0,
    },

    minNights: {
      type: Number,
      min: 1,
      default: 1,
    },

    applicableRoomTypes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "RoomType",
      },
    ],

    startsAt: {
      type: Date,
      required: true,
    },

    endsAt: {
      type: Date,
      required: true,
    },

    usageLimit: {
      type: Number,
      min: 1,
      default: null,
    },

    perGuestLimit: {
      type: Number,
      min: 1,
      default: 1,
    },

    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    status: {
      type: String,
      enum: ["DRAFT", "ACTIVE", "PAUSED"],
      default: "DRAFT",
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for offer status and validity date queries.
// The code field already defines its unique index via unique: true.
offerSchema.index({ status: 1, startsAt: 1, endsAt: 1 });

// Validate offer dates and percentage discount.
offerSchema.pre("validate", function () {
  if (this.code) {
    this.code = this.code.trim().toUpperCase();
  }

  if (
    this.startsAt &&
    this.endsAt &&
    this.endsAt <= this.startsAt
  ) {
    this.invalidate("endsAt", "End date must be after start date");
  }

  if (
    this.discountType === "PERCENTAGE" &&
    this.discountValue > 100
  ) {
    this.invalidate(
      "discountValue",
      "Percentage discount cannot exceed 100"
    );
  }
});

const Offer =
  mongoose.models.Offer || mongoose.model("Offer", offerSchema);

export default Offer;
