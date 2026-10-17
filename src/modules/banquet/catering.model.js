import mongoose from "mongoose";
import { MEAL_TYPES, FOOD_TYPES } from "./banquet.constants.js";

const cateringSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Package name is required"], trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    mealType: { type: String, enum: MEAL_TYPES, default: "dinner" },
    foodType: { type: String, enum: FOOD_TYPES, default: "veg" },
    pricePerPlate: { type: Number, required: [true, "Price per plate is required"], min: 0 },
    minGuests: { type: Number, min: 1, default: 1 },
    items: [{ type: String, trim: true }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

cateringSchema.index({ mealType: 1, isActive: 1 });

const CateringPackage = mongoose.model("CateringPackage", cateringSchema);

export default CateringPackage;