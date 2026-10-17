import mongoose from "mongoose";
import { ROOM_STATUS } from "../../constants/status.js";

const roomSchema = new mongoose.Schema(
  {
    roomNumber: {
      type: String,
      required: [true, "Room number is required"],
      trim: true,
      unique: true,
      maxlength: 20,
    },
    floor: {
      type: Number,
      required: [true, "Floor is required"],
      min: 0,
    },
    roomType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RoomType",
      required: [true, "Room type is required"],
    },
    status: {
      type: String,
      enum: Object.values(ROOM_STATUS),
      default: ROOM_STATUS.AVAILABLE,
    },
    priceOverride: {
      type: Number,
      min: 0,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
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

roomSchema.index({ roomType: 1 });
roomSchema.index({ status: 1 });
roomSchema.index({ floor: 1 });

const Room = mongoose.model("Room", roomSchema);

export default Room;