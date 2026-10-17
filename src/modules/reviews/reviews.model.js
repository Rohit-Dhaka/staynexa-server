import mongoose from "mongoose";

const rating = { type: Number, min: 1, max: 5, default: null };

const reviewSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      unique: true,
    },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: "Guest", default: null },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },

    guestName: { type: String, trim: true, default: "" },

    rating: { type: Number, required: true, min: 1, max: 5 },
    categories: {
      cleanliness: rating,
      service: rating,
      comfort: rating,
      food: rating,
      valueForMoney: rating,
    },
    comment: { type: String, trim: true, default: "", maxlength: 1000 },

    status: { type: String, enum: ["published", "hidden"], default: "published" },

    reply: {
      text: { type: String, trim: true, default: "", maxlength: 500 },
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

reviewSchema.index({ status: 1, createdAt: -1 });
reviewSchema.index({ rating: 1 });

const Review = mongoose.model("Review", reviewSchema);

export default Review;