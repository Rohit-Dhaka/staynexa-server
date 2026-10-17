import LeaveRequest from "./leaveRequest.model.js";
import LeaveBalance from "./leaveBalance.model.js";
import Attendance from "./attendance.model.js";
import Holiday from "./holiday.model.js";
import User from "../users/users.model.js";
import {
  ATTENDANCE_STATUS,
  ATTENDANCE_SOURCE,
  LEAVE_TYPE,
  LEAVE_STATUS,
  LEAVE_DAY_STATUS,
  LEAVE_DAY_PART,
  HOLIDAY_TYPE,
} from "../../constants/status.js";
import { ROLES } from "../../constants/roles.js";
import { toDayKey, fromDayKey, isValidDayKey } from "../../utils/dayKey.js";
import {
  getSettings,
  assertDateOpen,
  assertTracked,
  isPrivileged,
  TRACKED_ROLES,
} from "./attendance.service.js";

const MAX_SPAN_DAYS = 62;
const BACKDATE_DAYS = 7;
const BUCKETS = [LEAVE_TYPE.CASUAL, LEAVE_TYPE.SICK, LEAVE_TYPE.PAID];
const ACTIVE_STATUSES = [LEAVE_STATUS.PENDING, LEAVE_STATUS.APPROVED, LEAVE_STATUS.PARTIALLY_APPROVED];
const TYPE_LABEL = { casual: "Casual", sick: "Sick", paid: "Paid" };

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const yearOf = (dateKey) => Number(dateKey.slice(0, 4));
const idOf = (value) => String(value?._id || value);

const eachDayKey = (from, to) => {
  const start = fromDayKey(from);
  const keys = [];
  for (let i = 0; ; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = toDayKey(d);
    if (key > to) break;
    keys.push(key);
    if (keys.length > MAX_SPAN_DAYS) break;
  }
  return keys;
};

const populateRequest = (query) =>
  query.populate("user", "name email role profileImage").populate("reviewedBy", "name");

const getOrCreateBalance = async (userId, year, settings) => {
  const q = settings.leaveQuota;
  return LeaveBalance.findOneAndUpdate(
    { user: userId, year },
    {
      $setOnInsert: {
        casual: { allotted: q.casual, carriedForward: 0, used: 0 },
        sick: { allotted: q.sick, carriedForward: 0, used: 0 },
        paid: { allotted: q.paid, carriedForward: 0, used: 0 },
        unpaidTaken: 0,
      },
    },
    { new: true, upsert: true }
  );
};

const balanceView = (b) => {
  const view = { year: b.year, unpaidTaken: b.unpaidTaken };
  BUCKETS.forEach((type) => {
    view[type] = {
      allotted: b[type].allotted,
      carriedForward: b[type].carriedForward,
      used: b[type].used,
      remaining: b.remaining(type),
    };
  });
  return view;
};

const buildSuggestion = async (request, settings) => {
  const userId = idOf(request.user);
  const pending = request.days
    .filter((d) => d.status === LEAVE_DAY_STATUS.PENDING)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const years = [...new Set(pending.map((d) => yearOf(d.dateKey)))];
  const balances = {};
  for (const y of years) balances[y] = await getOrCreateBalance(userId, y, settings);

  const left = {};
  const days = pending.map((d) => {
    const y = yearOf(d.dateKey);
    let type = request.requestedType;
    let isPaid = false;

    if (type !== LEAVE_TYPE.UNPAID) {
      const key = `${y}|${type}`;
      if (left[key] === undefined) left[key] = balances[y].remaining(type);
      if (left[key] >= d.units) {
        left[key] -= d.units;
        isPaid = true;
      } else {
        type = LEAVE_TYPE.UNPAID;
      }
    }

    return {
      dayId: d._id,
      dateKey: d.dateKey,
      dayPart: d.dayPart,
      units: d.units,
      type,
      isPaid,
    };
  });

  return { days, balances };
};

export const applyLeave = async (data = {}, user) => {
  const forOther = data.userId && String(data.userId) !== String(user._id);
  if (forOther && !isPrivileged(user)) throw fail("Aap sirf apni leave apply kar sakte ho", 403);
  if (!forOther && !TRACKED_ROLES.includes(user.role)) throw fail("Aapki leave track nahi hoti", 403);

  const staff = await assertTracked(forOther ? data.userId : user._id);

  const type = data.type;
  if (!Object.values(LEAVE_TYPE).includes(type)) throw fail("Leave type valid nahi hai");

  const reason = String(data.reason || "").trim();
  if (!reason) throw fail("Leave ka reason likho");

  if (!isValidDayKey(data.fromDate) || !isValidDayKey(data.toDate)) {
    throw fail("From aur To date YYYY-MM-DD format mein do");
  }
  const fromDate = data.fromDate;
  const toDate = data.toDate;
  if (toDate < fromDate) throw fail("To date, From date ke baad ki honi chahiye");

  const half = data.halfDay;
  if (half) {
    if (![LEAVE_DAY_PART.FIRST_HALF, LEAVE_DAY_PART.SECOND_HALF].includes(half)) {
      throw fail("Half day first_half ya second_half hona chahiye");
    }
    if (fromDate !== toDate) throw fail("Half day leave sirf ek din ki ho sakti hai");
  }

  if (!isPrivileged(user)) {
    const minDate = new Date();
    minDate.setDate(minDate.getDate() - BACKDATE_DAYS);
    if (fromDate < toDayKey(minDate)) {
      throw fail(`Leave ${BACKDATE_DAYS} din se purani date ke liye apply nahi ho sakti. Manager se kaho`);
    }
  }

  const settings = await getSettings();
  assertDateOpen(fromDate, settings);

  const allKeys = eachDayKey(fromDate, toDate);
  if (allKeys.length > MAX_SPAN_DAYS) throw fail(`Ek request mein maximum ${MAX_SPAN_DAYS} din ki leave`);

  const holidays = await Holiday.find({
    dateKey: { $gte: fromDate, $lte: toDate },
    isActive: true,
    type: { $ne: HOLIDAY_TYPE.OPTIONAL },
  }).lean();
  const holidaySet = new Set(holidays.map((h) => h.dateKey));

  const skippedDays = [];
  const workingKeys = allKeys.filter((key) => {
    if (holidaySet.has(key)) {
      skippedDays.push({ date: key, reason: "Holiday" });
      return false;
    }
    if (settings.weeklyOffDays.includes(fromDayKey(key).getDay())) {
      skippedDays.push({ date: key, reason: "Weekly off" });
      return false;
    }
    return true;
  });

  if (workingKeys.length === 0) throw fail("Chuni hui dates par weekly off ya holiday hai, leave ki zarurat nahi");

  const keySet = new Set(workingKeys);

  const clashRequests = await LeaveRequest.find({
    user: staff._id,
    status: { $in: ACTIVE_STATUSES },
    "days.dateKey": { $in: workingKeys },
  }).select("days");
  const clashDates = new Set();
  clashRequests.forEach((r) =>
    r.days.forEach((d) => {
      if (keySet.has(d.dateKey) && d.status !== LEAVE_DAY_STATUS.REJECTED) clashDates.add(d.dateKey);
    })
  );
  if (clashDates.size) {
    throw fail(`In dino ki leave pehle se lagi hai: ${[...clashDates].sort().join(", ")}`, 409);
  }

  const records = await Attendance.find({ user: staff._id, dateKey: { $in: workingKeys } }).select(
    "dateKey status leaveRequest"
  );
  const worked = records.filter(
    (r) => !r.leaveRequest && [ATTENDANCE_STATUS.PRESENT, ATTENDANCE_STATUS.HALF_DAY].includes(r.status)
  );
  if (worked.length) {
    throw fail(
      `In dino ki attendance (present) lag chuki hai: ${worked.map((r) => r.dateKey).sort().join(", ")}`,
      409
    );
  }

  const days = workingKeys.map((key) => ({
    date: fromDayKey(key),
    dateKey: key,
    dayPart: half || LEAVE_DAY_PART.FULL,
    units: half ? 0.5 : 1,
    type,
    isPaid: type !== LEAVE_TYPE.UNPAID,
    status: LEAVE_DAY_STATUS.PENDING,
  }));

  const request = await LeaveRequest.create({
    user: staff._id,
    appliedBy: user._id,
    requestedType: type,
    fromDateKey: fromDate,
    toDateKey: toDate,
    reason,
    days,
  });

  if (forOther && data.autoApprove === true) {
    return reviewLeave(request._id, { action: "approve", note: "Manager ne apply karke approve kiya" }, user);
  }

  const saved = await populateRequest(LeaveRequest.findById(request._id));
  return { ...saved.toObject(), skippedDays };
};

export const reviewLeave = async (id, data = {}, user) => {
  if (!isPrivileged(user)) throw fail("Leave sirf manager ya admin approve kar sakta hai", 403);

  const request = await LeaveRequest.findById(id);
  if (!request) throw fail("Leave request nahi mili", 404);
  if (request.status !== LEAVE_STATUS.PENDING) throw fail("Ye request pehle hi review ho chuki hai");
  if (idOf(request.user) === idOf(user) && user.role !== ROLES.SUPER_ADMIN) {
    throw fail("Apni leave khud approve nahi kar sakte, super admin se karwao", 403);
  }

  const action = data.action;
  if (![ "approve", "reject" ].includes(action)) throw fail("Action approve ya reject hona chahiye");

  const settings = await getSettings();
  const note = String(data.note || "").trim();
  request.days.forEach((d) => assertDateOpen(d.dateKey, settings));

  const stamp = () => {
    request.reviewedBy = user._id;
    request.reviewedAt = new Date();
    request.reviewNote = note;
  };

  if (action === "reject") {
    if (!note) throw fail("Reject karne ka reason likho");
    request.days.forEach((d) => {
      d.status = LEAVE_DAY_STATUS.REJECTED;
    });
    request.status = LEAVE_STATUS.REJECTED;
    stamp();
    await request.save();
    return populateRequest(LeaveRequest.findById(request._id));
  }

  const userId = idOf(request.user);
  const { days: suggested, balances } = await buildSuggestion(request, settings);
  const suggestionMap = new Map(suggested.map((s) => [String(s.dayId), s]));

  const overrides = new Map();
  (data.decisions || []).forEach((o) => overrides.set(o.dateKey, o));
  for (const key of overrides.keys()) {
    if (!request.days.some((d) => d.dateKey === key)) throw fail(`${key} is request mein nahi hai`);
  }

  const plan = request.days.map((day) => {
    const base = suggestionMap.get(String(day._id));
    const o = overrides.get(day.dateKey);
    let decision = "approve";
    let type = base.type;

    if (o) {
      if (o.decision === "reject") decision = "reject";
      else if (o.decision && o.decision !== "approve") throw fail("Decision approve ya reject hona chahiye");
      if (o.type !== undefined) {
        if (!Object.values(LEAVE_TYPE).includes(o.type)) throw fail("Leave type valid nahi hai");
        type = o.type;
      }
    }
    return { day, decision, type, isPaid: type !== LEAVE_TYPE.UNPAID, dayNote: o?.note };
  });

  const approved = plan.filter((p) => p.decision === "approve");
  if (approved.length === 0 && !note) throw fail("Saare din reject ho rahe hain, reason likho");

  const need = {};
  approved
    .filter((p) => p.isPaid)
    .forEach((p) => {
      const key = `${yearOf(p.day.dateKey)}|${p.type}`;
      need[key] = (need[key] || 0) + p.day.units;
    });
  for (const [key, units] of Object.entries(need)) {
    const [y, type] = key.split("|");
    const remaining = balances[y].remaining(type);
    if (units > remaining) {
      throw fail(
        `${TYPE_LABEL[type]} leave balance ${remaining} din ka hai, ${units} din chahiye. Baaki din unpaid kar do`
      );
    }
  }

  const keys = approved.map((p) => p.day.dateKey);
  if (keys.length) {
    const existing = await Attendance.find({ user: userId, dateKey: { $in: keys } }).select(
      "dateKey status leaveRequest"
    );
    for (const rec of existing) {
      if (rec.leaveRequest && idOf(rec.leaveRequest) !== idOf(request._id)) {
        throw fail(`${rec.dateKey} par kisi aur leave ki attendance lagi hai`, 409);
      }
      if (!rec.leaveRequest && [ATTENDANCE_STATUS.PRESENT, ATTENDANCE_STATUS.HALF_DAY].includes(rec.status)) {
        throw fail(`${rec.dateKey} ko staff present mark hai, us din ki leave approve nahi ho sakti`, 409);
      }
    }
  }

  for (const p of approved) {
    const balance = balances[yearOf(p.day.dateKey)];
    if (p.isPaid) balance[p.type].used = round2(balance[p.type].used + p.day.units);
    else balance.unpaidTaken = round2(balance.unpaidTaken + p.day.units);
  }
  await Promise.all(Object.values(balances).map((b) => b.save()));

  const now = new Date();
  const ops = approved.map((p) => {
    const isHalf = p.day.dayPart !== LEAVE_DAY_PART.FULL;
    const set = {
      status: isHalf
        ? ATTENDANCE_STATUS.HALF_DAY
        : p.isPaid
        ? ATTENDANCE_STATUS.PAID_LEAVE
        : ATTENDANCE_STATUS.UNPAID_LEAVE,
      payableUnits: isHalf ? (p.isPaid ? 1 : 0.5) : p.isPaid ? 1 : 0,
      leaveType: p.type,
      isPaidLeave: p.isPaid,
      leaveRequest: request._id,
      source: ATTENDANCE_SOURCE.LEAVE,
      remarks: `Leave ${request.requestNumber}`,
      editedBy: user._id,
      editedAt: now,
    };
    if (!isHalf) {
      Object.assign(set, {
        checkInAt: null,
        checkOutAt: null,
        workedMinutes: 0,
        isLate: false,
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        overtimeMinutes: 0,
      });
    }
    return {
      updateOne: {
        filter: { user: userId, dateKey: p.day.dateKey },
        update: { $set: set, $setOnInsert: { date: fromDayKey(p.day.dateKey), markedBy: user._id } },
        upsert: true,
        setDefaultsOnInsert: true,
      },
    };
  });
  if (ops.length) await Attendance.bulkWrite(ops, { ordered: false });

  plan.forEach((p) => {
    p.day.status = p.decision === "approve" ? LEAVE_DAY_STATUS.APPROVED : LEAVE_DAY_STATUS.REJECTED;
    p.day.type = p.type;
    p.day.isPaid = p.decision === "approve" ? p.isPaid : false;
    if (p.dayNote !== undefined) p.day.note = String(p.dayNote).slice(0, 200);
  });

  request.status =
    approved.length === plan.length
      ? LEAVE_STATUS.APPROVED
      : approved.length === 0
      ? LEAVE_STATUS.REJECTED
      : LEAVE_STATUS.PARTIALLY_APPROVED;
  stamp();
  await request.save();

  return populateRequest(LeaveRequest.findById(request._id));
};

export const cancelLeave = async (id, data = {}, user) => {
  const request = await LeaveRequest.findById(id);
  if (!request) throw fail("Leave request nahi mili", 404);

  const isOwner = idOf(request.user) === idOf(user);
  if (!isOwner && !isPrivileged(user)) throw fail("Ye request aapki nahi hai", 403);
  if (!ACTIVE_STATUSES.includes(request.status)) throw fail("Ye request cancel nahi ho sakti");

  const reason = String(data.reason || "").trim();

  if (request.status === LEAVE_STATUS.PENDING) {
    request.status = LEAVE_STATUS.CANCELLED;
    request.cancelledBy = user._id;
    request.cancelledAt = new Date();
    request.cancelReason = reason;
    await request.save();
    return populateRequest(LeaveRequest.findById(request._id));
  }

  if (!isPrivileged(user)) throw fail("Approve hui leave sirf manager ya admin cancel kar sakta hai", 403);
  if (!reason) throw fail("Cancel ka reason likho");

  const settings = await getSettings();
  const approvedDays = request.days.filter((d) => d.status === LEAVE_DAY_STATUS.APPROVED);
  approvedDays.forEach((d) => assertDateOpen(d.dateKey, settings));

  const userId = idOf(request.user);
  const balances = {};
  for (const d of approvedDays) {
    const y = yearOf(d.dateKey);
    if (!balances[y]) balances[y] = await getOrCreateBalance(userId, y, settings);
    const b = balances[y];
    if (d.isPaid) b[d.type].used = Math.max(round2(b[d.type].used - d.units), 0);
    else b.unpaidTaken = Math.max(round2(b.unpaidTaken - d.units), 0);
  }
  await Promise.all(Object.values(balances).map((b) => b.save()));

  const records = await Attendance.find({ leaveRequest: request._id });
  for (const rec of records) {
    if (rec.checkInAt) {
      const worked = rec.workedMinutes || 0;
      rec.status = rec.checkOutAt
        ? worked >= settings.fullDayMinutes
          ? ATTENDANCE_STATUS.PRESENT
          : worked >= settings.halfDayMinutes
          ? ATTENDANCE_STATUS.HALF_DAY
          : ATTENDANCE_STATUS.ABSENT
        : ATTENDANCE_STATUS.PRESENT;
      rec.payableUnits =
        rec.status === ATTENDANCE_STATUS.PRESENT ? 1 : rec.status === ATTENDANCE_STATUS.HALF_DAY ? 0.5 : 0;
      rec.leaveRequest = null;
      rec.leaveType = null;
      rec.isPaidLeave = false;
      rec.source = ATTENDANCE_SOURCE.SELF;
      rec.remarks = "";
      await rec.save();
    } else {
      await rec.deleteOne();
    }
  }

  approvedDays.forEach((d) => {
    d.status = LEAVE_DAY_STATUS.REJECTED;
    d.isPaid = false;
    d.note = "Cancelled";
  });
  request.status = LEAVE_STATUS.CANCELLED;
  request.cancelledBy = user._id;
  request.cancelledAt = new Date();
  request.cancelReason = reason;
  await request.save();

  return populateRequest(LeaveRequest.findById(request._id));
};

export const getLeave = async (id, user) => {
  const request = await populateRequest(LeaveRequest.findById(id));
  if (!request) throw fail("Leave request nahi mili", 404);

  const isOwner = idOf(request.user) === idOf(user);
  if (!isOwner && !isPrivileged(user)) throw fail("Leave request nahi mili", 404);

  const result = request.toObject();
  const settings = await getSettings();

  const years = [...new Set(request.days.map((d) => yearOf(d.dateKey)))];
  const views = {};
  for (const y of years) {
    views[y] = balanceView(await getOrCreateBalance(idOf(request.user), y, settings));
  }
  result.balances = views;

  if (request.status === LEAVE_STATUS.PENDING && isPrivileged(user)) {
    const { days } = await buildSuggestion(request, settings);
    result.suggestion = days;
  }
  return result;
};

export const listLeaves = async (query = {}, user) => {
  const { status, userId, from, to, page = 1, limit = 20 } = query;

  const filter = {};
  if (!isPrivileged(user)) filter.user = user._id;
  else if (userId) filter.user = userId;

  if (status) filter.status = { $in: String(status).split(",") };
  if (from) {
    if (!isValidDayKey(from)) throw fail("From date YYYY-MM-DD format mein do");
    filter.toDateKey = { $gte: from };
  }
  if (to) {
    if (!isValidDayKey(to)) throw fail("To date YYYY-MM-DD format mein do");
    filter.fromDateKey = { $lte: to };
  }

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const [items, total, countRows] = await Promise.all([
    populateRequest(
      LeaveRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
    ),
    LeaveRequest.countDocuments(filter),
    isPrivileged(user)
      ? LeaveRequest.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
      : Promise.resolve([]),
  ]);

  const counts = Object.fromEntries(countRows.map((r) => [r._id, r.count]));
  return { items, total, page: pageNum, pages: Math.ceil(total / limitNum) || 1, counts };
};

export const getBalance = async ({ userId, year } = {}, user) => {
  const targetId = isPrivileged(user) && userId ? userId : user._id;
  if (isPrivileged(user) && userId) await assertTracked(userId);
  else if (!TRACKED_ROLES.includes(user.role)) throw fail("Aapki leave track nahi hoti", 403);

  const y = Number(year) || new Date().getFullYear();
  const settings = await getSettings();
  const balance = await getOrCreateBalance(targetId, y, settings);
  return { user: targetId, ...balanceView(balance) };
};

export const listBalances = async ({ year } = {}, user) => {
  if (!isPrivileged(user)) throw fail("Ye list sirf manager ya admin dekh sakta hai", 403);

  const y = Number(year) || new Date().getFullYear();
  const settings = await getSettings();
  const staff = await User.find({ role: { $in: TRACKED_ROLES }, isActive: true })
    .select("name email role")
    .sort({ name: 1 })
    .lean();

  const rows = await Promise.all(
    staff.map(async (s) => ({
      user: s,
      balance: balanceView(await getOrCreateBalance(s._id, y, settings)),
    }))
  );
  return { year: y, rows };
};

export const adjustBalance = async (data = {}, user) => {
  if (!isPrivileged(user)) throw fail("Balance sirf manager ya admin badal sakta hai", 403);

  const type = data.type;
  if (!BUCKETS.includes(type)) throw fail("Leave type casual, sick ya paid hona chahiye");
  await assertTracked(data.userId);

  const y = Number(data.year) || new Date().getFullYear();
  const settings = await getSettings();
  const balance = await getOrCreateBalance(data.userId, y, settings);

  ["allotted", "carriedForward"].forEach((key) => {
    if (data[key] === undefined) return;
    const n = Number(data[key]);
    if (Number.isNaN(n) || n < 0) throw fail(`${key} valid number hona chahiye`);
    balance[type][key] = n;
  });

  await balance.save();
  return { user: data.userId, ...balanceView(balance) };
};