import mongoose from "mongoose";
import { ADVANCE_STATUS, SALARY_PAYMENT_METHODS } from "./payroll.constants.js";

const recoverySchema = new mongoose.Schema(
  {
    periodKey: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    payroll: { type: mongoose.Schema.Types.ObjectId, ref: "Payroll", default: null },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const salaryAdvanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: [true, "Advance amount is required"], min: 1 },
    givenOn: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    reason: { type: String, trim: true, default: "", maxlength: 300 },
    method: { type: String, enum: SALARY_PAYMENT_METHODS, default: "cash" },
    reference: { type: String, trim: true, default: "", maxlength: 100 },

    installments: { type: Number, default: 1, min: 1, max: 36 },
    installmentAmount: { type: Number, default: 0, min: 0 },
    firstRecoveryPeriod: { type: String, required: true, match: /^\d{4}-\d{2}$/ },

    recoveredAmount: { type: Number, default: 0, min: 0 },
    recoveries: { type: [recoverySchema], default: [] },

    status: { type: String, enum: Object.values(ADVANCE_STATUS), default: ADVANCE_STATUS.ACTIVE },
    cancelReason: { type: String, trim: true, default: "", maxlength: 300 },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

salaryAdvanceSchema.virtual("balanceAmount").get(function () {
  return Math.max(Math.round((this.amount - this.recoveredAmount + Number.EPSILON) * 100) / 100, 0);
});

salaryAdvanceSchema.pre("validate", function () {
  this.installmentAmount = Math.ceil(this.amount / this.installments);

  if (this.status === ADVANCE_STATUS.ACTIVE && this.recoveredAmount >= this.amount) {
    this.status = ADVANCE_STATUS.CLOSED;
  }
});

salaryAdvanceSchema.index({ user: 1, status: 1 });
salaryAdvanceSchema.index({ firstRecoveryPeriod: 1, status: 1 });

const SalaryAdvance = mongoose.model("SalaryAdvance", salaryAdvanceSchema);

export default SalaryAdvance;