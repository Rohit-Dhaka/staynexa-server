import mongoose from "mongoose";
import { PRICING_TYPES, SETUP_STYLES } from "./banquet.constants.js";

const hallSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Hall name is required"], trim: true, maxlength: 100, unique: true },
    code: { type: String, trim: true, uppercase: true, maxlength: 20, default: "" },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    floor: { type: Number, default: 0 },
    areaSqFt: { type: Number, min: 0, default: 0 },
    capacityMin: { type: Number, min: 0, default: 0 },
    capacityMax: { type: Number, required: [true, "Maximum capacity is required"], min: 1 },
    pricingType: { type: String, enum: PRICING_TYPES, default: "per_hour" },
    rate: { type: Number, required: [true, "Rate is required"], min: 0 },
    bufferMinutes: { type: Number, min: 0, default: 60 },
    amenities: [{ type: String, trim: true }],
    setupStyles: [{ type: String, enum: SETUP_STYLES }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const Hall = mongoose.model("Hall", hallSchema);

export default Hall;