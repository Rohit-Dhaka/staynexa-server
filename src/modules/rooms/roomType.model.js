import mongoose from "mongoose";

const roomTypeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Room type name is required"],
      trim: true,
      unique: true,
      maxlength: 80,
    },
    images: [
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
],
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    basePrice: {
      type: Number,
      required: [true, "Base price is required"],
      min: 0,
    },
    capacity: {
      adults: { type: Number, required: true, min: 1, default: 2 },
      children: { type: Number, min: 0, default: 0 },
    },
    bedType: {
      type: String,
      enum: ["single", "double", "queen", "king", "twin"],
      default: "double",
    },
    sizeSqFt: {
      type: Number,
      min: 0,
      default: 0,
    },
    amenities: {
      type: [String],
      default: [],
    },
    images: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: "" },
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

roomTypeSchema.index({ isActive: 1 });

const RoomType = mongoose.model("RoomType", roomTypeSchema);

export default RoomType;