import Attendance from "./attendance.model.js";
// import { createNotification } from "../notifications/notifications.service.js";
import {createNotification,notifyRoles,} from "../notifications/notifications.service.js";
import AttendanceSettings from "./attendanceSettings.model.js";
import Holiday from "./holiday.model.js";
import User from "../users/users.model.js";
import {
  ATTENDANCE_STATUS,
  ATTENDANCE_SOURCE,
  HOLIDAY_TYPE,
  LEAVE_TYPE,
} from "../../constants/status.js";
import { ROLES } from "../../constants/roles.js";
import { toDayKey, fromDayKey, isValidDayKey } from "../../utils/dayKey.js";

export const TRACKED_ROLES = [ROLES.STAFF, ROLES.MANAGER];
const PRIVILEGED_ROLES = [ROLES.SUPER_ADMIN, ROLES.MANAGER];

const MANUAL_STATUSES = [
  ATTENDANCE_STATUS.PRESENT,
  ATTENDANCE_STATUS.ABSENT,
  ATTENDANCE_STATUS.HALF_DAY,
  ATTENDANCE_STATUS.UNPAID_LEAVE,
  ATTENDANCE_STATUS.WEEKLY_OFF,
  ATTENDANCE_STATUS.HOLIDAY,
];

const STATUS_UNITS = {
  [ATTENDANCE_STATUS.PRESENT]: 1,
  [ATTENDANCE_STATUS.ABSENT]: 0,
  [ATTENDANCE_STATUS.HALF_DAY]: 0.5,
  [ATTENDANCE_STATUS.PAID_LEAVE]: 1,
  [ATTENDANCE_STATUS.UNPAID_LEAVE]: 0,
  [ATTENDANCE_STATUS.WEEKLY_OFF]: 1,
  [ATTENDANCE_STATUS.HOLIDAY]: 1,
};

const STATUS_CODE = {
  [ATTENDANCE_STATUS.PRESENT]: "P",
  [ATTENDANCE_STATUS.ABSENT]: "A",
  [ATTENDANCE_STATUS.HALF_DAY]: "HD",
  [ATTENDANCE_STATUS.PAID_LEAVE]: "PL",
  [ATTENDANCE_STATUS.UNPAID_LEAVE]: "UL",
  [ATTENDANCE_STATUS.WEEKLY_OFF]: "WO",
  [ATTENDANCE_STATUS.HOLIDAY]: "H",
};

const EMPTY_METRICS = {
  workedMinutes: 0,
  isLate: false,
  lateMinutes: 0,
  earlyLeaveMinutes: 0,
  overtimeMinutes: 0,
};

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const sendAttendanceNotification = async ({
  recipient,
  title,
  message,
  link = "/attendance",
  metadata = {},
}) => {
  try {
    await createNotification({
      recipient,
      title,
      message,
      category: "attendance",
      link,
      metadata,
    });
  } catch (error) {
    console.error(
      "Attendance notification failed:",
      error.message,
    );
  }
};

const notifyAttendanceAdmins = async ({
  title,
  message,
  metadata = {},
}) => {
  try {
    const result = await notifyRoles({
      roles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
      title,
      message,
      category: "attendance",
      link: "/attendance",
      metadata,
    });

    console.log("Attendance admin notifications created:", result.created);
  } catch (error) {
    console.error("Attendance admin notification failed:", error);
  }
};

export const isPrivileged = (user) => PRIVILEGED_ROLES.includes(user?.role);

const requirePrivileged = (user, message) => {
  if (!isPrivileged(user)) throw fail(message, 403);
};

export const unitsForStatus = (status) => STATUS_UNITS[status] ?? 0;

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const minutesOfDay = (date) => date.getHours() * 60 + date.getMinutes();

const buildTime = (dateKey, hhmm) => {
  if (!TIME_REGEX.test(String(hhmm))) throw fail("Time HH:MM format mein do (jaise 10:30)");
  const [h, m] = hhmm.split(":").map(Number);
  const d = fromDayKey(dateKey);
  d.setHours(h, m, 0, 0);
  return d;
};

const requireDayKey = (value, label = "Date") => {
  if (!isValidDayKey(value)) throw fail(`${label} YYYY-MM-DD format mein do`);
  return value;
};

const lastDayKey = (year, month) => toDayKey(new Date(year, month, 0));

export const getSettings = () => AttendanceSettings.getSettings();

export const assertDateOpen = (dateKey, settings) => {
  if (settings.lockedUntil && dateKey <= settings.lockedUntil) {
    throw fail("Ye mahina lock ho chuka hai (salary ban chuki hai). Super admin se unlock karwao", 423);
  }
};

export const assertTracked = async (userId) => {
  const staff = await User.findById(userId).select("name email role isActive createdAt");
  if (!staff || !TRACKED_ROLES.includes(staff.role)) throw fail("Staff nahi mila", 404);
  if (!staff.isActive) throw fail("Ye staff deactivated hai");
  return staff;
};

export const classifyDay = async (dateKey, settings) => {
  const holiday = await Holiday.findOne({
    dateKey,
    isActive: true,
    type: { $ne: HOLIDAY_TYPE.OPTIONAL },
  }).lean();
  if (holiday) return { type: ATTENDANCE_STATUS.HOLIDAY, name: holiday.name };

  if (settings.weeklyOffDays.includes(fromDayKey(dateKey).getDay())) {
    return { type: ATTENDANCE_STATUS.WEEKLY_OFF, name: "Weekly off" };
  }
  return null;
};

export const computeMetrics = ({ checkInAt, checkOutAt, settings }) => {
  const out = { ...EMPTY_METRICS };
  const shiftStart = toMinutes(settings.shiftStart);
  const shiftEnd = toMinutes(settings.shiftEnd);

  if (checkInAt) {
    const late = minutesOfDay(checkInAt) - shiftStart;
    if (late > settings.graceMinutes) {
      out.isLate = true;
      out.lateMinutes = late;
    }
  }

  if (checkInAt && checkOutAt) {
    out.workedMinutes = Math.max(Math.round((checkOutAt - checkInAt) / 60000), 0);

    const outMinute = minutesOfDay(checkOutAt);
    if (outMinute < shiftEnd) out.earlyLeaveMinutes = shiftEnd - outMinute;

    // Overtime = worked time beyond a full day, once it passes the minimum threshold.
    const extra = out.workedMinutes - settings.fullDayMinutes;
    if (extra >= settings.overtimeAfterMinutes) out.overtimeMinutes = extra;
  }
  return out;
};


const deriveStatus = (workedMinutes, settings) => {
  if (workedMinutes >= settings.fullDayMinutes) return ATTENDANCE_STATUS.PRESENT;
  if (workedMinutes >= settings.halfDayMinutes) return ATTENDANCE_STATUS.HALF_DAY;
  return ATTENDANCE_STATUS.ABSENT;
};

export const updateSettings = async (data = {}, user) => {
  requirePrivileged(user, "Settings sirf manager ya admin badal sakta hai");
  const settings = await getSettings();

  ["shiftStart", "shiftEnd"].forEach((key) => {
    if (data[key] === undefined) return;
    if (!TIME_REGEX.test(String(data[key]))) throw fail(`${key} HH:MM format mein do`);
    settings[key] = data[key];
  });

  ["graceMinutes", "fullDayMinutes", "halfDayMinutes", "overtimeAfterMinutes", "lateMarksPerHalfDay"].forEach((key) => {
    if (data[key] === undefined) return;
    const n = Number(data[key]);
    if (Number.isNaN(n) || n < 0) throw fail(`${key} valid number hona chahiye`);
    settings[key] = n;
  });

  if (settings.halfDayMinutes > settings.fullDayMinutes) {
    throw fail("Half day ke minute poore din se zyada nahi ho sakte");
  }
  if (toMinutes(settings.shiftEnd) <= toMinutes(settings.shiftStart)) {
    throw fail("Shift ka end time start ke baad hona chahiye");
  }

  if (data.weeklyOffDays !== undefined) {
    const days = [...new Set((data.weeklyOffDays || []).map(Number))];
    if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw fail("Weekly off din 0 (Sunday) se 6 (Saturday) ke beech hone chahiye");
    }
    settings.weeklyOffDays = days;
  }

  if (data.leaveQuota) {
    ["casual", "sick", "paid"].forEach((key) => {
      if (data.leaveQuota[key] === undefined) return;
      const n = Number(data.leaveQuota[key]);
      if (Number.isNaN(n) || n < 0) throw fail(`${key} quota valid number hona chahiye`);
      settings.leaveQuota[key] = n;
    });
  }

  if (data.allowSelfClockIn !== undefined) settings.allowSelfClockIn = Boolean(data.allowSelfClockIn);

  settings.updatedBy = user._id;
  await settings.save();
  return settings;
};

export const markAttendance = async (data = {}, user) => {
  requirePrivileged(user, "Attendance sirf manager ya admin mark kar sakta hai");

  const dateKey = requireDayKey(data.date);
  if (dateKey > toDayKey()) throw fail("Future date ki attendance mark nahi ho sakti");

  const status = data.status;
  if (status === ATTENDANCE_STATUS.PAID_LEAVE) {
    throw fail("Create a leave request for paid leave so that the leave balance is deducted correctly")
  }
  if (!MANUAL_STATUSES.includes(status)) throw fail("Status valid nahi hai");

  const settings = await getSettings();
  assertDateOpen(dateKey, settings);
  const staff = await assertTracked(data.userId);

  let record = await Attendance.findOne({ user: staff._id, dateKey });
  if (record?.leaveRequest) throw fail("Is din ki approved leave hai. Pehle leave cancel karo");

  const checkInAt = data.checkIn ? buildTime(dateKey, data.checkIn) : null;
  const checkOutAt = data.checkOut ? buildTime(dateKey, data.checkOut) : null;
  if (checkOutAt && !checkInAt) throw fail("Check-out ke saath check-in time bhi do");
  if (checkInAt && checkOutAt && checkOutAt <= checkInAt) throw fail("Check-out should be available only after check-in.");

  const withTimes = [ATTENDANCE_STATUS.PRESENT, ATTENDANCE_STATUS.HALF_DAY].includes(status);
  const metrics = withTimes && checkInAt ? computeMetrics({ checkInAt, checkOutAt, settings }) : EMPTY_METRICS;

  const fields = {
    status,
    checkInAt: withTimes ? checkInAt : null,
    checkOutAt: withTimes ? checkOutAt : null,
    ...metrics,
    payableUnits: STATUS_UNITS[status],
    leaveType: status === ATTENDANCE_STATUS.UNPAID_LEAVE ? LEAVE_TYPE.UNPAID : null,
    isPaidLeave: false,
    source: ATTENDANCE_SOURCE.MANUAL,
    remarks: String(data.remarks || "").trim(),
  };

  if (record) {
    record.set(fields);
    record.editedBy = user._id;
    record.editedAt = new Date();
  } else {
    record = new Attendance({
      user: staff._id,
      dateKey,
      date: fromDayKey(dateKey),
      markedBy: user._id,
      ...fields,
    });
  }

  // await record.save();
  // return record;
  await record.save();

await sendAttendanceNotification({
  recipient: staff._id,
  title: "Attendance Updated",
  message: `Your attendance for ${dateKey} has been marked as ${status}.`,
  metadata: {
    attendanceId: String(record._id),
    dateKey,
    status,
    updatedBy: String(user._id),
  },
});

return record;
};

export const bulkMark = async (data = {}, user) => {
  requirePrivileged(user, "Attendance sirf manager ya admin mark kar sakta hai");

  const dateKey = data.date ? requireDayKey(data.date) : toDayKey();
  if (dateKey > toDayKey()) throw fail("Future date ki attendance mark nahi ho sakti");

  const status = data.status || ATTENDANCE_STATUS.PRESENT;
  if (![ATTENDANCE_STATUS.PRESENT, ATTENDANCE_STATUS.ABSENT].includes(status)) {
    throw fail("Bulk mein sirf present ya absent mark ho sakta hai");
  }

  const settings = await getSettings();
  assertDateOpen(dateKey, settings);

  const dayType = await classifyDay(dateKey, settings);
  if (dayType && data.force !== true) {
    throw fail(`${dateKey} ko ${dayType.name} hai. Phir bhi mark karna ho to force bhejo`);
  }

  const filter = { role: { $in: TRACKED_ROLES }, isActive: true };
  if (Array.isArray(data.userIds) && data.userIds.length) filter._id = { $in: data.userIds };

  const staff = await User.find(filter).select("_id").lean();
  if (!staff.length) throw fail("Koi staff nahi mila");

  const ops = staff.map((s) => ({
    updateOne: {
      filter: { user: s._id, dateKey },
      update: {
        $setOnInsert: {
          date: fromDayKey(dateKey),
          status,
          payableUnits: STATUS_UNITS[status],
          source: ATTENDANCE_SOURCE.MANUAL,
          remarks: String(data.remarks || "").trim(),
          markedBy: user._id,
        },
      },
      upsert: true,
    },
  }));

  // const result = await Attendance.bulkWrite(ops, { ordered: false });
  // const created = result.upsertedCount || 0;
  // return { date: dateKey, requested: staff.length, created, skipped: staff.length - created };


  const result = await Attendance.bulkWrite(ops, {
  ordered: false,
});

const created = result.upsertedCount || 0;

// Notify only users whose attendance records were newly inserted.
const upsertedIds = result.upsertedIds || {};
const createdIndexes = Object.keys(upsertedIds).map(Number);

await Promise.all(
  createdIndexes.map(async (index) => {
    const staffMember = staff[index];
    if (!staffMember) return;

    await sendAttendanceNotification({
      recipient: staffMember._id,
      title: "Attendance Marked",
      message: `Your attendance for ${dateKey} has been marked as ${status}.`,
      metadata: {
        dateKey,
        status,
        action: "bulk_mark",
        markedBy: String(user._id),
      },
    });
  }),
);

return {
  date: dateKey,
  requested: staff.length,
  created,
  skipped: staff.length - created,
};

};

export const clockIn = async (user) => {
  const settings = await getSettings();
  if (!settings.allowSelfClockIn) throw fail("Self clock-in band hai, manager se attendance lagwao", 403);
  if (!TRACKED_ROLES.includes(user.role)) throw fail("Aapki attendance track nahi hoti", 403);

  const now = new Date();
  const dateKey = toDayKey(now);
  assertDateOpen(dateKey, settings);

  let record = await Attendance.findOne({ user: user._id, dateKey });
  if (record?.checkInAt) throw fail("Aaj ka clock-in ho chuka hai");
  if (
    record &&
    [ATTENDANCE_STATUS.PAID_LEAVE, ATTENDANCE_STATUS.UNPAID_LEAVE].includes(record.status)
  ) {
    throw fail("Aaj aapki leave hai, clock-in nahi ho sakta");
  }

  const metrics = computeMetrics({ checkInAt: now, checkOutAt: null, settings });

  if (record) {
    record.checkInAt = now;
    record.isLate = metrics.isLate;
    record.lateMinutes = metrics.lateMinutes;
    if (!record.leaveRequest) {
      record.status = ATTENDANCE_STATUS.PRESENT;
      record.payableUnits = 1;
      record.source = ATTENDANCE_SOURCE.SELF;
    }
  } else {
    record = new Attendance({
      user: user._id,
      dateKey,
      date: fromDayKey(dateKey),
      status: ATTENDANCE_STATUS.PRESENT,
      checkInAt: now,
      isLate: metrics.isLate,
      lateMinutes: metrics.lateMinutes,
      payableUnits: 1,
      source: ATTENDANCE_SOURCE.SELF,
      markedBy: user._id,
    });
  }

  // await record.save();
  // return record;
  await record.save();

await sendAttendanceNotification({
  recipient: user._id,
  title: "Clock-in Successful",
  message: `Your clock-in has been recorded at ${now.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  })}.`,
  metadata: {
    attendanceId: String(record._id),
    dateKey,
    action: "clock_in",
    isLate: record.isLate,
  },
});
if (user.role === ROLES.STAFF) {
  await notifyAttendanceAdmins({
    title: "Staff Clocked In",
    message: `${user.name || "A staff member"} clocked in at ${now.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    })}.`,
    metadata: {
      staffId: String(user._id),
      attendanceId: String(record._id),
      dateKey,
      action: "clock_in",
    },
  });
}

return record;
};

export const clockOut = async (user) => {
  const settings = await getSettings();
  const now = new Date();
  const dateKey = toDayKey(now);
  assertDateOpen(dateKey, settings);

  const record = await Attendance.findOne({ user: user._id, dateKey });
  if (!record?.checkInAt) throw fail("Pehle clock-in karo");
  if (record.checkOutAt) throw fail("Aaj ka clock-out ho chuka hai");
  if (now <= record.checkInAt) throw fail("Clock-out time check-in ke baad ka hona chahiye");

  const metrics = computeMetrics({ checkInAt: record.checkInAt, checkOutAt: now, settings });
  record.set(metrics);
  record.checkOutAt = now;

  if (!record.leaveRequest) {
    record.status = deriveStatus(metrics.workedMinutes, settings);
    record.payableUnits = STATUS_UNITS[record.status];
  }

  // await record.save();
  // return record;
  await record.save();

await sendAttendanceNotification({
  recipient: user._id,
  title: "Clock-out Successful",
  message: `Your clock-out has been recorded at ${now.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  })}.`,
  metadata: {
    attendanceId: String(record._id),
    dateKey,
    action: "clock_out",
    workedMinutes: record.workedMinutes,
    overtimeMinutes: record.overtimeMinutes,
    status: record.status,
  },
});

if (user.role === ROLES.STAFF) {
  await notifyAttendanceAdmins({
    title: "Staff Clocked Out",
    message: `${user.name || "A staff member"} clocked out at ${now.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    })}.`,
    metadata: {
      staffId: String(user._id),
      attendanceId: String(record._id),
      dateKey,
      action: "clock_out",
      status: record.status,
    },
  });
}


return record;
};

export const getMyToday = async (user) => {
  const settings = await getSettings();
  const dateKey = toDayKey();
  const [record, dayType] = await Promise.all([
    Attendance.findOne({ user: user._id, dateKey }),
    classifyDay(dateKey, settings),
  ]);

  const onFullLeave =
    record && [ATTENDANCE_STATUS.PAID_LEAVE, ATTENDANCE_STATUS.UNPAID_LEAVE].includes(record.status);
  const tracked = TRACKED_ROLES.includes(user.role);

  return {
    dateKey,
    serverTime: new Date(),
    record,
    dayType,
    shift: { start: settings.shiftStart, end: settings.shiftEnd, graceMinutes: settings.graceMinutes },
    canClockIn: tracked && settings.allowSelfClockIn && !record?.checkInAt && !onFullLeave,
    canClockOut: tracked && Boolean(record?.checkInAt) && !record?.checkOutAt,
  };
};

export const getDailySheet = async ({ date } = {}, user) => {
  requirePrivileged(user, "Ye sheet sirf manager ya admin dekh sakta hai");

  const dateKey = date ? requireDayKey(date) : toDayKey();
  const settings = await getSettings();

  const [staff, records, dayType] = await Promise.all([
    User.find({ role: { $in: TRACKED_ROLES }, isActive: true })
      .select("name email role profileImage")
      .sort({ name: 1 })
      .lean(),
    Attendance.find({ dateKey }).lean(),
    classifyDay(dateKey, settings),
  ]);

  const byUser = new Map(records.map((r) => [String(r.user), r]));
  const summary = { total: staff.length, notMarked: 0 };
  Object.values(ATTENDANCE_STATUS).forEach((s) => (summary[s] = 0));

  const rows = staff.map((s) => {
    const record = byUser.get(String(s._id)) || null;
    const status = record ? record.status : dayType ? dayType.type : "not_marked";
    if (status === "not_marked") summary.notMarked += 1;
    else summary[status] += 1;

    return {
      user: s,
      status,
      isAutoDay: !record && Boolean(dayType),
      record,
      missingCheckOut: Boolean(record?.checkInAt && !record?.checkOutAt && dateKey < toDayKey()),
    };
  });

  return { date: dateKey, dayType, isLocked: Boolean(settings.lockedUntil && dateKey <= settings.lockedUntil), summary, rows };
};

export const getMonthlySheet = async ({ year, month, userId } = {}, user) => {
  const y = Number(year) || new Date().getFullYear();
  const m = Number(month) || new Date().getMonth() + 1;
  if (m < 1 || m > 12) throw fail("Month 1 se 12 ke beech do");

  const total = new Date(y, m, 0).getDate();
  const keys = Array.from({ length: total }, (_, i) => toDayKey(new Date(y, m - 1, i + 1)));
  const first = keys[0];
  const last = keys[total - 1];

  const targetId = isPrivileged(user) ? userId : user._id;

  const recordFilter = { dateKey: { $gte: first, $lte: last } };
  if (targetId) recordFilter.user = targetId;

  const [settings, records, holidays] = await Promise.all([
    getSettings(),
    Attendance.find(recordFilter).lean(),
    Holiday.find({
      dateKey: { $gte: first, $lte: last },
      isActive: true,
      type: { $ne: HOLIDAY_TYPE.OPTIONAL },
    }).lean(),
  ]);

  const recordUserIds = [...new Set(records.map((r) => String(r.user)))];
  const userFilter = {
    role: { $in: TRACKED_ROLES },
    $or: [{ isActive: true }, { _id: { $in: recordUserIds } }],
  };
  if (targetId) userFilter._id = targetId;

  
  const staff = await User.find(userFilter)
  .select("name email role profileImage isActive createdAt joiningDate")
  .sort({ name: 1 })
  .lean();

  const holidayMap = new Map(holidays.map((h) => [h.dateKey, h]));
  const recordMap = new Map(records.map((r) => [`${r.user}|${r.dateKey}`, r]));
  const todayKey = toDayKey();

  const rows = staff.map((s) => {
    const joinKey = toDayKey(s.joiningDate || s.createdAt);
    const totals = {
      present: 0,
      halfDay: 0,
      absent: 0,
      paidLeave: 0,
      unpaidLeave: 0,
      weeklyOff: 0,
      holidays: 0,
      notMarked: 0,
      lateCount: 0,
      missingCheckOut: 0,
      workedMinutes: 0,
      overtimeMinutes: 0,
      payableDays: 0,
    };

    const days = keys.map((key) => {
      const rec = recordMap.get(`${s._id}|${key}`);

      if (rec) {
        const isHalfLeave = rec.leaveRequest && rec.status === ATTENDANCE_STATUS.HALF_DAY;
        const map = {
          [ATTENDANCE_STATUS.PRESENT]: "present",
          [ATTENDANCE_STATUS.HALF_DAY]: "halfDay",
          [ATTENDANCE_STATUS.ABSENT]: "absent",
          [ATTENDANCE_STATUS.PAID_LEAVE]: "paidLeave",
          [ATTENDANCE_STATUS.UNPAID_LEAVE]: "unpaidLeave",
          [ATTENDANCE_STATUS.WEEKLY_OFF]: "weeklyOff",
          [ATTENDANCE_STATUS.HOLIDAY]: "holidays",
        };
        totals[map[rec.status]] += 1;
        totals.payableDays += rec.payableUnits;
        totals.workedMinutes += rec.workedMinutes || 0;
        totals.overtimeMinutes += rec.overtimeMinutes || 0;
        if (rec.isLate) totals.lateCount += 1;
        if (rec.checkInAt && !rec.checkOutAt && key < todayKey) totals.missingCheckOut += 1;

        return {
          date: key,
          status: rec.status,
          code: isHalfLeave ? "HL" : STATUS_CODE[rec.status],
          units: rec.payableUnits,
          isLate: rec.isLate,
          isLeave: Boolean(rec.leaveRequest),
          checkInAt: rec.checkInAt,
          checkOutAt: rec.checkOutAt,
        };
      }

      if (key < joinKey) return { date: key, status: null, code: "", units: 0 };

      const holiday = holidayMap.get(key);
      if (holiday) {
        totals.holidays += 1;
        totals.payableDays += 1;
        return { date: key, status: ATTENDANCE_STATUS.HOLIDAY, code: "H", units: 1, auto: true, note: holiday.name };
      }

      if (settings.weeklyOffDays.includes(fromDayKey(key).getDay())) {
        totals.weeklyOff += 1;
        totals.payableDays += 1;
        return { date: key, status: ATTENDANCE_STATUS.WEEKLY_OFF, code: "WO", units: 1, auto: true };
      }

      if (key > todayKey) return { date: key, status: null, code: "", units: 0 };

      totals.notMarked += 1;
      return { date: key, status: "not_marked", code: "-", units: 0 };
    });

    return {
      user: { _id: s._id, name: s.name, email: s.email, role: s.role, profileImage: s.profileImage, isActive: s.isActive },
      days,
      totals,
    };
  });

  return {
    year: y,
    month: m,
    days: keys,
    isLocked: Boolean(settings.lockedUntil && last <= settings.lockedUntil),
    weeklyOffDays: settings.weeklyOffDays,
    holidays: holidays.map((h) => ({ date: h.dateKey, name: h.name })),
    rows,
  };
};

export const listAttendance = async (query = {}, user) => {
  const { userId, from, to, status, page = 1, limit = 31 } = query;

  const filter = {};
  if (!isPrivileged(user)) filter.user = user._id;
  else if (userId) filter.user = userId;

  if (from || to) {
    filter.dateKey = {};
    if (from) filter.dateKey.$gte = requireDayKey(from, "From date");
    if (to) filter.dateKey.$lte = requireDayKey(to, "To date");
  }
  if (status) filter.status = status;

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 31, 1), 100);

  const [items, totalCount] = await Promise.all([
    Attendance.find(filter)
      .populate("user", "name email role")
      .sort({ dateKey: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Attendance.countDocuments(filter),
  ]);

  return { items, total: totalCount, page: pageNum, pages: Math.ceil(totalCount / limitNum) || 1 };
};

export const listHolidays = async ({ year } = {}) => {
  const y = Number(year) || new Date().getFullYear();
  return Holiday.find({ dateKey: { $gte: `${y}-01-01`, $lte: `${y}-12-31` }, isActive: true }).sort({ dateKey: 1 });
};

export const createHoliday = async (data = {}, user) => {
  requirePrivileged(user, "Holiday sirf manager ya admin add kar sakta hai");
  const dateKey = requireDayKey(data.date);
  if (!String(data.name || "").trim()) throw fail("Holiday ka naam zaroori hai");
  if (data.type && !Object.values(HOLIDAY_TYPE).includes(data.type)) throw fail("Holiday type valid nahi hai");

  return Holiday.create({
    dateKey,
    name: String(data.name).trim(),
    type: data.type || HOLIDAY_TYPE.PUBLIC,
    createdBy: user._id,
  });
};

export const updateHoliday = async (id, data = {}, user) => {
  requirePrivileged(user, "Holiday sirf manager ya admin badal sakta hai");
  const holiday = await Holiday.findById(id);
  if (!holiday) throw fail("Holiday nahi mila", 404);

  if (data.name !== undefined) {
    if (!String(data.name).trim()) throw fail("Holiday ka naam zaroori hai");
    holiday.name = String(data.name).trim();
  }
  if (data.type !== undefined) {
    if (!Object.values(HOLIDAY_TYPE).includes(data.type)) throw fail("Holiday type valid nahi hai");
    holiday.type = data.type;
  }
  if (data.isActive !== undefined) holiday.isActive = Boolean(data.isActive);

  await holiday.save();
  return holiday;
};

export const deleteHoliday = async (id, user) => {
  requirePrivileged(user, "Holiday sirf manager ya admin hata sakta hai");
  const holiday = await Holiday.findByIdAndDelete(id);
  if (!holiday) throw fail("Holiday nahi mila", 404);
  return holiday;
};

export const lockMonth = async ({ year, month } = {}, user) => {
  requirePrivileged(user, "Month lock sirf manager ya admin kar sakta hai");
  const y = Number(year);
  const m = Number(month);
  if (!y || !m || m < 1 || m > 12) throw fail("Year aur month valid nahi hain");

  const last = lastDayKey(y, m);
  if (last >= toDayKey()) throw fail("Mahina abhi khatam nahi hua, lock nahi ho sakta");

  const settings = await getSettings();
  if (!settings.lockedUntil || last > settings.lockedUntil) settings.lockedUntil = last;
  settings.updatedBy = user._id;
  await settings.save();
  return { lockedUntil: settings.lockedUntil };
};

export const unlockMonth = async ({ year, month } = {}, user) => {
  if (user?.role !== ROLES.SUPER_ADMIN) throw fail("Unlock sirf super admin kar sakta hai", 403);
  const y = Number(year);
  const m = Number(month);
  if (!y || !m || m < 1 || m > 12) throw fail("Year aur month valid nahi hain");

  const first = toDayKey(new Date(y, m - 1, 1));
  const settings = await getSettings();
  if (settings.lockedUntil && settings.lockedUntil >= first) {
    settings.lockedUntil = toDayKey(new Date(y, m - 1, 0));
    settings.updatedBy = user._id;
    await settings.save();
  }
  return { lockedUntil: settings.lockedUntil };
};