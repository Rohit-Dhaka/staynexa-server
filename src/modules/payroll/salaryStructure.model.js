import mongoose from "mongoose";
import { PAY_DAYS_BASIS } from "./payroll.constants.js";

const allowanceSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Allowance name is required"], trim: true, maxlength: 60 },
    amount: { type: Number, required: [true, "Allowance amount is required"], min: 0 },
  },
  { _id: true }
);

const salaryStructureSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    effectiveFrom: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },

    basic: { type: Number, required: [true, "Basic salary is required"], min: 0 },
    allowances: { type: [allowanceSchema], default: [] },

    payDaysBasis: { type: String, enum: Object.values(PAY_DAYS_BASIS), default: PAY_DAYS_BASIS.CALENDAR },
    fixedDays: { type: Number, default: 30, min: 1, max: 31 },

    overtimeRatePerHour: { type: Number, default: 0, min: 0 },

    pfApplicable: { type: Boolean, default: false },
    esiApplicable: { type: Boolean, default: false },
    ptApplicable: { type: Boolean, default: false },

    bank: {
      bankName: { type: String, trim: true, default: "", maxlength: 80 },
      accountHolder: { type: String, trim: true, default: "", maxlength: 80 },
      accountLast4: { type: String, trim: true, default: "", match: /^\d{0,4}$/ },
      ifsc: { type: String, trim: true, uppercase: true, default: "", maxlength: 11 },
      upiId: { type: String, trim: true, default: "", maxlength: 80 },
    },

    note: { type: String, trim: true, default: "", maxlength: 300 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

salaryStructureSchema.virtual("grossMonthly").get(function () {
  const extra = (this.allowances || []).reduce((sum, a) => sum + a.amount, 0);
  return Math.round((this.basic + extra + Number.EPSILON) * 100) / 100;
});

salaryStructureSchema.statics.getEffectiveFor = function (userId, dateKey) {
  return this.findOne({ user: userId, isActive: true, effectiveFrom: { $lte: dateKey } }).sort({
    effectiveFrom: -1,
  });
};

salaryStructureSchema.index({ user: 1, effectiveFrom: 1 }, { unique: true });

const SalaryStructure = mongoose.model("SalaryStructure", salaryStructureSchema);

export default SalaryStructure;