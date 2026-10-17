import mongoose from "mongoose";
import { HOLIDAY_TYPE } from "../../constants/status.js";
import { toDayKey, fromDayKey } from "../../utils/dayKey.js";

const holidaySchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    dateKey: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    name: { type: String, required: [true, "Holiday ka naam zaroori hai"], trim: true, maxlength: 100 },
    type: { type: String, enum: Object.values(HOLIDAY_TYPE), default: HOLIDAY_TYPE.PUBLIC },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

holidaySchema.pre("validate", function () {
  if (this.date && !this.dateKey) this.dateKey = toDayKey(this.date);
  if (this.dateKey && !this.date) this.date = fromDayKey(this.dateKey);
});

holidaySchema.index({ date: 1 });

const Holiday = mongoose.model("Holiday", holidaySchema);

export default Holiday;