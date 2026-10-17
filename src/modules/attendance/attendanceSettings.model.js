import mongoose from "mongoose";

const timeField = (fallback) => ({
  type: String,
  default: fallback,
  match: [/^([01]\d|2[0-3]):[0-5]\d$/, "Time HH:MM format mein do (jaise 10:00)"],
});

const attendanceSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },

    shiftStart: timeField("10:00"),
    shiftEnd: timeField("19:00"),
    graceMinutes: { type: Number, default: 15, min: 0 },

    fullDayMinutes: { type: Number, default: 480, min: 0 },
    halfDayMinutes: { type: Number, default: 240, min: 0 },
    overtimeAfterMinutes: { type: Number, default: 30, min: 0 },
    lateMarksPerHalfDay: { type: Number, default: 0, min: 0 },

    weeklyOffDays: { type: [Number], default: [0] },

    leaveQuota: {
      casual: { type: Number, default: 12, min: 0 },
      sick: { type: Number, default: 6, min: 0 },
      paid: { type: Number, default: 12, min: 0 },
    },

    allowSelfClockIn: { type: Boolean, default: true },
    lockedUntil: { type: String, default: "" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

attendanceSettingsSchema.statics.getSettings = function () {
  return this.findOneAndUpdate(
    { key: "default" },
    { $setOnInsert: { key: "default" } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

const AttendanceSettings = mongoose.model("AttendanceSettings", attendanceSettingsSchema);

export default AttendanceSettings;