import mongoose from "mongoose";
import { ID_PROOF_TYPE } from "../../constants/status.js";

const idProofSchema = new mongoose.Schema(
  {
    type: { type: String, enum: [...Object.values(ID_PROOF_TYPE), ""], default: "" },
    number: { type: String, trim: true, maxlength: 40, default: "" },
    imageUrl: { type: String, default: "" },
    verified: { type: Boolean, default: false },
  },
  { _id: false }
);

const guestSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Guest name is required"],
      trim: true,
      maxlength: 100,
    },

    phone: {
      type: String,
      required: [true, "Guest phone is required"],
      unique: true,
      trim: true,
      maxlength: 20,
    },
    email: { type: String, trim: true, lowercase: true, default: "" },
    gender: { type: String, enum: ["male", "female", "other"], default: "male" },
    dateOfBirth: { type: Date, default: null },
    address: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    country: { type: String, trim: true, default: "India" },
    idProof: { type: idProofSchema, default: () => ({}) },
    notes: { type: String, trim: true, default: "", maxlength: 500 },
    isVip: { type: Boolean, default: false },
    isBlacklisted: { type: Boolean, default: false },
    blacklistReason: { type: String, trim: true, default: "", maxlength: 300 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

guestSchema.index({ name: 1 });
guestSchema.index({ email: 1 });
guestSchema.index({ isVip: 1, isBlacklisted: 1 });

const Guest = mongoose.model("Guest", guestSchema);

export default Guest;