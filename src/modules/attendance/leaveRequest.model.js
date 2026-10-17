import mongoose from "mongoose";
import {
  LEAVE_TYPE,
  LEAVE_STATUS,
  LEAVE_DAY_STATUS,
  LEAVE_DAY_PART,
} from "../../constants/status.js";

const leaveDaySchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    dateKey: { type: String, required: true },
    dayPart: { type: String, enum: Object.values(LEAVE_DAY_PART), default: LEAVE_DAY_PART.FULL },
    units: { type: Number, enum: [0.5, 1], default: 1 },
    type: { type: String, enum: Object.values(LEAVE_TYPE), required: true },
    isPaid: { type: Boolean, default: false },
    status: { type: String, enum: Object.values(LEAVE_DAY_STATUS), default: LEAVE_DAY_STATUS.PENDING },
    note: { type: String, trim: true, default: "", maxlength: 200 },
  },
  { _id: true }
);

const leaveRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, unique: true, trim: true },

    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    requestedType: { type: String, enum: Object.values(LEAVE_TYPE), required: true },
    fromDateKey: { type: String, required: true },
    toDateKey: { type: String, required: true },
    reason: { type: String, required: [true, "Leave ka reason zaroori hai"], trim: true, maxlength: 500 },

    days: { type: [leaveDaySchema], default: [] },

    totalUnits: { type: Number, default: 0 },
    approvedUnits: { type: Number, default: 0 },
    paidUnits: { type: Number, default: 0 },
    unpaidUnits: { type: Number, default: 0 },

    status: { type: String, enum: Object.values(LEAVE_STATUS), default: LEAVE_STATUS.PENDING },

    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, default: "", maxlength: 300 },

    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, trim: true, default: "", maxlength: 300 },
  },
  { timestamps: true }
);

leaveRequestSchema.methods.recalculate = function () {
  let total = 0;
  let approved = 0;
  let paid = 0;
  let unpaid = 0;

  this.days.forEach((d) => {
    total += d.units;
    if (d.status === LEAVE_DAY_STATUS.APPROVED) {
      approved += d.units;
      if (d.isPaid) paid += d.units;
      else unpaid += d.units;
    }
  });

  this.totalUnits = total;
  this.approvedUnits = approved;
  this.paidUnits = paid;
  this.unpaidUnits = unpaid;
  return this;
};

leaveRequestSchema.pre("validate", function () {
  if (!this.requestNumber) {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    this.requestNumber = `LV-${stamp}${rand}`;
  }
  if (this.days?.length) this.recalculate();
});

leaveRequestSchema.index({ user: 1, status: 1 });
leaveRequestSchema.index({ status: 1, createdAt: -1 });
leaveRequestSchema.index({ "days.dateKey": 1 });

const LeaveRequest = mongoose.model("LeaveRequest", leaveRequestSchema);

export default LeaveRequest;