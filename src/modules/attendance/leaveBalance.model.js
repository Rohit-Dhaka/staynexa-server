import mongoose from "mongoose";

const bucketSchema = new mongoose.Schema(
  {
    allotted: { type: Number, default: 0, min: 0 },
    carriedForward: { type: Number, default: 0, min: 0 },
    used: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const leaveBalanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    year: { type: Number, required: true },

    casual: { type: bucketSchema, default: () => ({}) },
    sick: { type: bucketSchema, default: () => ({}) },
    paid: { type: bucketSchema, default: () => ({}) },

    unpaidTaken: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

leaveBalanceSchema.methods.remaining = function (type) {
  const bucket = this[type];
  if (!bucket || typeof bucket.allotted !== "number") return null;
  return Math.max(bucket.allotted + bucket.carriedForward - bucket.used, 0);
};

leaveBalanceSchema.index({ user: 1, year: 1 }, { unique: true });

const LeaveBalance = mongoose.model("LeaveBalance", leaveBalanceSchema);

export default LeaveBalance;