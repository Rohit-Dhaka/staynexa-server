import mongoose from "mongoose";
import { PAYROLL_STATUS, EARNING_KIND, DEDUCTION_KIND, SALARY_PAYMENT_METHODS } from "./payroll.constants.js";

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const earningLineSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: Object.values(EARNING_KIND), default: EARNING_KIND.OTHER },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    amount: { type: Number, required: true, min: 0 },
    isManual: { type: Boolean, default: false },
  },
  { _id: true }
);

const deductionLineSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: Object.values(DEDUCTION_KIND), default: DEDUCTION_KIND.OTHER },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    amount: { type: Number, required: true, min: 0 },
    isManual: { type: Boolean, default: false },
    advance: { type: mongoose.Schema.Types.ObjectId, ref: "SalaryAdvance", default: null },
  },
  { _id: true }
);

const payrollSchema = new mongoose.Schema(
  {
    payrollNumber: { type: String, unique: true, trim: true },

    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    periodKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },

    structure: { type: mongoose.Schema.Types.ObjectId, ref: "SalaryStructure", default: null },
    monthlyGross: { type: Number, default: 0, min: 0 },
    payDaysBasis: { type: Number, default: 30, min: 1 },
    dailyRate: { type: Number, default: 0, min: 0 },

    attendance: {
      calendarDays: { type: Number, default: 0 },
      present: { type: Number, default: 0 },
      halfDay: { type: Number, default: 0 },
      paidLeave: { type: Number, default: 0 },
      unpaidLeave: { type: Number, default: 0 },
      absent: { type: Number, default: 0 },
      weeklyOff: { type: Number, default: 0 },
      holidays: { type: Number, default: 0 },
      notMarked: { type: Number, default: 0 },
      lateCount: { type: Number, default: 0 },
      lateLopDays: { type: Number, default: 0 },
      overtimeMinutes: { type: Number, default: 0 },
      payableDays: { type: Number, default: 0 },
      lopDays: { type: Number, default: 0 },
    },

    earningLines: { type: [earningLineSchema], default: [] },
    deductionLines: { type: [deductionLineSchema], default: [] },

    grossEarnings: { type: Number, default: 0, min: 0 },
    totalDeductions: { type: Number, default: 0, min: 0 },
    netPay: { type: Number, default: 0, min: 0 },
    shortfall: { type: Number, default: 0, min: 0 },

    status: { type: String, enum: Object.values(PAYROLL_STATUS), default: PAYROLL_STATUS.DRAFT },
    remarks: { type: String, trim: true, default: "", maxlength: 300 },

    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    paidAt: { type: Date, default: null },
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    paymentMethod: { type: String, enum: [...SALARY_PAYMENT_METHODS, null], default: null },
    paymentReference: { type: String, trim: true, default: "", maxlength: 100 },

    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    cancelReason: { type: String, trim: true, default: "", maxlength: 300 },
  },
  { timestamps: true }
);

payrollSchema.methods.recalculate = function () {
  const gross = this.earningLines.reduce((sum, line) => sum + line.amount, 0);
  const deductions = this.deductionLines.reduce((sum, line) => sum + line.amount, 0);

  this.grossEarnings = round2(gross);
  this.totalDeductions = round2(deductions);
  this.netPay = Math.max(Math.round(gross - deductions), 0);
  this.shortfall = deductions > gross ? round2(deductions - gross) : 0;
  return this;
};

payrollSchema.pre("validate", function () {
  if (!this.payrollNumber) {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    this.payrollNumber = `PR-${this.periodKey.replace("-", "")}-${stamp}${rand}`;
  }

  const locked = this.status !== PAYROLL_STATUS.DRAFT;
  const linesChanged = this.isModified("earningLines") || this.isModified("deductionLines");

  if (!this.isNew && locked && linesChanged) {
    this.invalidate("earningLines", "An approved or paid payslip cannot be changed");
    return;
  }
  if (!locked) this.recalculate();
});

payrollSchema.index({ user: 1, periodKey: 1 }, { unique: true });
payrollSchema.index({ periodKey: 1, status: 1 });

const Payroll = mongoose.model("Payroll", payrollSchema);

export default Payroll;