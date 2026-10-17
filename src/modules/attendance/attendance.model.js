import mongoose from "mongoose";
import { ATTENDANCE_STATUS, ATTENDANCE_SOURCE, LEAVE_TYPE } from "../../constants/status.js";
import { toDayKey, fromDayKey } from "../../utils/dayKey.js";

const attendanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: Date, required: true },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },

    status: { type: String, enum: Object.values(ATTENDANCE_STATUS), required: true },

    checkInAt: { type: Date, default: null },
    checkOutAt: { type: Date, default: null },
    workedMinutes: { type: Number, default: 0, min: 0 },
    isLate: { type: Boolean, default: false },
    lateMinutes: { type: Number, default: 0, min: 0 },
    earlyLeaveMinutes: { type: Number, default: 0, min: 0 },
    overtimeMinutes: { type: Number, default: 0, min: 0 },

    payableUnits: { type: Number, default: 0, min: 0, max: 1 },

    leaveType: { type: String, enum: [...Object.values(LEAVE_TYPE), null], default: null },
    isPaidLeave: { type: Boolean, default: false },
    leaveRequest: { type: mongoose.Schema.Types.ObjectId, ref: "LeaveRequest", default: null },

    source: { type: String, enum: Object.values(ATTENDANCE_SOURCE), default: ATTENDANCE_SOURCE.MANUAL },
    remarks: { type: String, trim: true, default: "", maxlength: 300 },

    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    editedAt: { type: Date, default: null },

    isLocked: { type: Boolean, default: false },
    lockedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

attendanceSchema.pre("validate", function () {
  if (this.date && !this.dateKey) this.dateKey = toDayKey(this.date);
  if (this.dateKey && !this.date) this.date = fromDayKey(this.dateKey);

  if (this.checkInAt && this.checkOutAt && this.checkOutAt <= this.checkInAt) {
    this.invalidate("checkOutAt", "Check-out time check-in ke baad ka hona chahiye");
  }
});

attendanceSchema.index({ user: 1, dateKey: 1 }, { unique: true });
attendanceSchema.index({ dateKey: 1, status: 1 });
attendanceSchema.index({ user: 1, date: 1 });
attendanceSchema.index({ leaveRequest: 1 });

const Attendance = mongoose.model("Attendance", attendanceSchema);

export default Attendance;