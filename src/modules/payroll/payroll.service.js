import Payroll from "./payroll.model.js";
import SalaryStructure from "./salaryStructure.model.js";
import PayrollSettings from "./payrollSettings.model.js";
import User from "../users/users.model.js";
import { ROLES } from "../../constants/roles.js";
import { toDayKey } from "../../utils/dayKey.js";
import {
  getMonthlySheet,
  getSettings as getAttendanceSettings,
  lockMonth,
} from "../attendance/attendance.service.js";
import {
  PAYROLL_STATUS,
  PAY_DAYS_BASIS,
  EARNING_KIND,
  DEDUCTION_KIND,
  SALARY_PAYMENT_METHODS,
} from "./payroll.constants.js";
import {
  fail,
  round2,
  requirePeriod,
  requireText,
  optionalText,
  toNumber,
  pageParams,
} from "./payroll.validator.js";
import {
  PAYROLL_TRACKED_ROLES,
  isPayrollAdmin,
  requireAdmin,
  assertCanManage,
  assertPayee,
  dueAdvanceRecoveries,
  applyAdvanceRecovery,
  reverseAdvanceRecoveries,
} from "./salary.service.js";

const { DRAFT, APPROVED, PAID, CANCELLED } = PAYROLL_STATUS;

const currentPeriod = () => toDayKey().slice(0, 7);

const parsePeriod = (period) => {
  const key = requirePeriod(period);
  const [year, month] = key.split("-").map(Number);
  const days = new Date(year, month, 0).getDate();
  return { key, year, month, days, last: `${key}-${String(days).padStart(2, "0")}` };
};

const manageableRoles = (user) => (user.role === ROLES.MANAGER ? [ROLES.STAFF] : PAYROLL_TRACKED_ROLES);

const hotelInfo = () => ({
  name: process.env.HOTEL_NAME || "StayNexa",
  address: process.env.HOTEL_ADDRESS || "",
  phone: process.env.HOTEL_PHONE || "",
  email: process.env.HOTEL_EMAIL || "",
});

const populatePayslip = (query) =>
  query
    .populate("user", "name email role profileImage")
    .populate("approvedBy", "name")
    .populate("paidBy", "name");

const sumAmount = (lines) => lines.reduce((sum, line) => sum + line.amount, 0);

const computeSlip = ({
  structure,
  totals,
  calendarDays,
  payrollSettings,
  manualEarnings,
  manualDeductions,
  advances,
}) => {
  const monthlyGross = structure.grossMonthly;
  const basisDays = structure.payDaysBasis === PAY_DAYS_BASIS.FIXED ? structure.fixedDays : calendarDays;
  const dailyRate = monthlyGross > 0 ? monthlyGross / basisDays : 0;

  const payableDays = Math.min(totals.payableDays, calendarDays);
  const lopDays = round2(Math.max(calendarDays - payableDays, 0));
  const lateLopDays = 0;

  const totalLop = Math.min(lopDays, calendarDays);
  const factor =
    monthlyGross > 0 ? Math.min(Math.max(1 - (totalLop * dailyRate) / monthlyGross, 0), 1) : 0;

  // Earnings are shown in full; the unpaid part is shown as a deduction line.
  const basicEarned = round2(structure.basic * factor);
  let lopAmount = round2(structure.basic - basicEarned);
  const earningLines = [{ kind: EARNING_KIND.BASIC, label: "Basic salary", amount: structure.basic }];

  structure.allowances.forEach((allowance) => {
    const earned = round2(allowance.amount * factor);
    lopAmount = round2(lopAmount + (allowance.amount - earned));
    earningLines.push({
      kind: EARNING_KIND.ALLOWANCE,
      label: allowance.name,
      amount: allowance.amount,
    });
  });

  const overtimeHours = totals.overtimeMinutes / 60;
  if (structure.overtimeRatePerHour > 0 && overtimeHours > 0) {
    const amount = round2(overtimeHours * structure.overtimeRatePerHour * payrollSettings.overtimeMultiplier);
    if (amount > 0) {
      earningLines.push({
        kind: EARNING_KIND.OVERTIME,
        label: `Overtime (${round2(overtimeHours)} hrs)`,
        amount,
      });
    }
  }

  manualEarnings.forEach((line) => {
    earningLines.push({ kind: line.kind, label: line.label, amount: line.amount, isManual: true });
  });

  const earnedGross = round2(sumAmount(earningLines) - lopAmount);
  const deductionLines = [];

  const pf = payrollSettings.pf;
  if (structure.pfApplicable && pf.enabled && basicEarned > 0) {
    const amount = Math.round((basicEarned * pf.employeePercent) / 100);
    if (amount > 0) {
      deductionLines.push({
        kind: DEDUCTION_KIND.PF,
        label: `Provident fund (${pf.employeePercent}%)`,
        amount,
      });
    }
  }

  const professionalTax = payrollSettings.professionalTax;
  if (
    structure.ptApplicable &&
    professionalTax.enabled &&
    professionalTax.amount > 0 &&
    monthlyGross >= professionalTax.minGross
  ) {
    deductionLines.push({
      kind: DEDUCTION_KIND.PROFESSIONAL_TAX,
      label: "Professional tax",
      amount: professionalTax.amount,
    });
  }

  let available = Math.max(
    earnedGross - sumAmount(deductionLines) - sumAmount(manualDeductions),
    0
  );

  advances.forEach(({ advance, amount }) => {
    const applied = Math.min(amount, available);
    if (applied <= 0) return;
    deductionLines.push({
      kind: DEDUCTION_KIND.ADVANCE,
      label: (advance.reason ? `Advance recovery (${advance.reason})` : "Salary advance recovery").slice(0, 100),
      amount: round2(applied),
      advance: advance._id,
    });
    available = round2(available - applied);
  });

  manualDeductions.forEach((line) => {
    deductionLines.push({ kind: line.kind, label: line.label, amount: line.amount, isManual: true });
  });

  if (lopAmount > 0) {
    deductionLines.unshift({
      kind: DEDUCTION_KIND.OTHER,
      label: `Loss of pay (${totalLop} day${totalLop === 1 ? "" : "s"})`,
      amount: lopAmount,
    });
  }

  return {
    monthlyGross,
    basisDays,
    dailyRate: round2(dailyRate),
    earningLines,
    deductionLines,
    attendance: {
      calendarDays,
      present: totals.present,
      halfDay: totals.halfDay,
      paidLeave: totals.paidLeave,
      unpaidLeave: totals.unpaidLeave,
      absent: totals.absent,
      weeklyOff: totals.weeklyOff,
      holidays: totals.holidays,
      notMarked: totals.notMarked,
      lateCount: totals.lateCount,
      lateLopDays,
      overtimeMinutes: totals.overtimeMinutes,
      payableDays: round2(payableDays),
      lopDays,
    },
  };
};

export const generatePayroll = async (data = {}, user) => {
  requireAdmin(user, "Only a manager or admin can generate payroll");

  const p = parsePeriod(data.period);
  if (p.key >= currentPeriod() && data.allowOngoing !== true) {
    throw fail("Payroll can be generated only after the month ends. Turn on the preview option to generate early");
  }

  const [payrollSettings, attendanceSettings, sheet] = await Promise.all([
    PayrollSettings.getSettings(),
    getAttendanceSettings(),
    getMonthlySheet({ year: p.year, month: p.month }, user),
  ]);

  const rowByUser = new Map(sheet.rows.map((row) => [String(row.user._id), row]));

  const filter = { role: { $in: manageableRoles(user) }, isActive: true };
  if (Array.isArray(data.userIds) && data.userIds.length) filter._id = { $in: data.userIds };
  const people = await User.find(filter)
    .select("name role createdAt joiningDate")
    .sort({ name: 1 });
  const ids = people.map((person) => person._id);

  const [structures, existing] = await Promise.all([
    SalaryStructure.find({ user: { $in: ids }, isActive: true, effectiveFrom: { $lte: p.last } }).sort({
      effectiveFrom: 1,
    }),
    Payroll.find({ periodKey: p.key, user: { $in: ids } }),
  ]);

  const structureByUser = new Map();
  structures.forEach((structure) => structureByUser.set(String(structure.user), structure));
  const existingByUser = new Map(existing.map((doc) => [String(doc.user), doc]));

  const result = {
    period: p.key,
    created: 0,
    updated: 0,
    skipped: [],
    failed: [],
    warnings: [],
  };

  for (const person of people) {
    const id = String(person._id);
    const current = existingByUser.get(id);

    if (current && [APPROVED, PAID].includes(current.status)) {
      result.skipped.push({ name: person.name, reason: `The payslip is already ${current.status}` });
      continue;
    }

    // Use the joining date; fall back to account creation if it is empty.
    if (toDayKey(person.joiningDate || person.createdAt) > p.last) {
      result.skipped.push({ name: person.name, reason: "Joined after this month" });
      continue;
    }

    const structure = structureByUser.get(id);
    if (!structure) {
      result.skipped.push({ name: person.name, reason: "No salary structure is set" });
      continue;
    }

    const row = rowByUser.get(id);
    if (!row) {
      result.skipped.push({ name: person.name, reason: "No attendance data found" });
      continue;
    }

    try {
      const advances = await dueAdvanceRecoveries(person._id, p.key);
      const manualEarnings = current
        ? current.earningLines
            .filter((line) => line.isManual)
            .map((line) => ({ kind: line.kind, label: line.label, amount: line.amount }))
        : [];
      const manualDeductions = current
        ? current.deductionLines
            .filter((line) => line.isManual)
            .map((line) => ({ kind: line.kind, label: line.label, amount: line.amount }))
        : [];

      const slip = computeSlip({
        structure,
        totals: row.totals,
        calendarDays: p.days,
        payrollSettings,
        attendanceSettings,
        manualEarnings,
        manualDeductions,
        advances,
      });

      const doc =
        current ||
        new Payroll({ user: person._id, year: p.year, month: p.month, periodKey: p.key });

      doc.set({
        structure: structure._id,
        monthlyGross: slip.monthlyGross,
        payDaysBasis: slip.basisDays,
        dailyRate: slip.dailyRate,
        attendance: slip.attendance,
        earningLines: slip.earningLines,
        deductionLines: slip.deductionLines,
        status: DRAFT,
        generatedBy: user._id,
        cancelledAt: null,
        cancelledBy: null,
        cancelReason: "",
      });

      await doc.save();

      if (current) result.updated += 1;
      else result.created += 1;

      if (row.totals.notMarked > 0) {
        result.warnings.push(`${person.name}: ${row.totals.notMarked} day(s) have no attendance`);
      }
    } catch (err) {
      result.failed.push({
        name: person.name,
        reason: err.message || "Unknown payroll generation error",
      });
    }
  }

  return result;
};


export const getPeriodSummary = async ({ period } = {}, user) => {
  requireAdmin(user);
  const p = parsePeriod(period);

  const people = await User.find({ role: { $in: manageableRoles(user) }, isActive: true })
    .select("name email role createdAt")
    .sort({ name: 1 })
    .lean();
  const ids = people.map((person) => person._id);

  const [slips, structures] = await Promise.all([
    Payroll.find({ periodKey: p.key, user: { $in: ids } })
      .select("user status grossEarnings totalDeductions netPay")
      .lean(),
    SalaryStructure.find({ user: { $in: ids }, isActive: true, effectiveFrom: { $lte: p.last } })
      .select("user")
      .lean(),
  ]);

  const hasStructure = new Set(structures.map((s) => String(s.user)));
  const slipByUser = new Map(slips.map((s) => [String(s.user), s]));

  const byStatus = { draft: 0, approved: 0, paid: 0, cancelled: 0 };
  const totals = { gross: 0, deductions: 0, net: 0 };
  slips.forEach((slip) => {
    byStatus[slip.status] += 1;
    if (slip.status !== CANCELLED) {
      totals.gross += slip.grossEarnings;
      totals.deductions += slip.totalDeductions;
      totals.net += slip.netPay;
    }
  });

  const eligible = people.filter((person) => toDayKey(person.createdAt) <= p.last);

  return {
    period: p.key,
    isOngoing: p.key >= currentPeriod(),
    totalStaff: eligible.length,
    byStatus,
    totals: {
      gross: round2(totals.gross),
      deductions: round2(totals.deductions),
      net: round2(totals.net),
    },
    missingStructure: eligible
      .filter((person) => !hasStructure.has(String(person._id)))
      .map((person) => ({ _id: person._id, name: person.name, role: person.role })),
    withoutPayslip: eligible.filter(
      (person) => hasStructure.has(String(person._id)) && !slipByUser.has(String(person._id))
    ).length,
  };
};

export const listPayslips = async (query = {}, user) => {
  const { period, status, userId } = query;
  const { page, limit } = pageParams(query, 50);
  const mine = String(query.mine) === "true";

  const filter = {};
  if (period) filter.periodKey = requirePeriod(period);

  if (!isPayrollAdmin(user) || mine) {
    filter.user = user._id;
    filter.status = { $in: [APPROVED, PAID] };
    if (status && [APPROVED, PAID].includes(status)) filter.status = status;
  } else {
    if (status) filter.status = status;
    if (userId) filter.user = userId;

    if (user.role === ROLES.MANAGER) {
      const staffIds = await User.find({ role: ROLES.STAFF }).distinct("_id");
      const allowed = userId ? staffIds.filter((id) => String(id) === String(userId)) : staffIds;
      filter.user = { $in: allowed };
    }
  }

  const [items, total] = await Promise.all([
    populatePayslip(
      Payroll.find(filter)
        .sort({ periodKey: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
    ),
    Payroll.countDocuments(filter),
  ]);

  return { items, total, page, pages: Math.ceil(total / limit) || 1 };
};

export const getPayslip = async (id, user) => {
  const doc = await populatePayslip(Payroll.findById(id));
  if (!doc) throw fail("Payslip not found", 404);

  const ownerId = String(doc.user?._id || doc.user);
  const isOwner = ownerId === String(user._id);

  if (!isPayrollAdmin(user)) {
    if (!isOwner || ![APPROVED, PAID].includes(doc.status)) throw fail("Payslip not found", 404);
  } else if (user.role === ROLES.MANAGER && !isOwner && doc.user?.role !== ROLES.STAFF) {
    throw fail("Only a super admin can view a manager's payslip", 403);
  }

  const structure = doc.structure ? await SalaryStructure.findById(doc.structure).select("bank") : null;
  return { ...doc.toObject(), hotel: hotelInfo(), bank: structure?.bank || null };
};

const loadForAdmin = async (id, user) => {
  requireAdmin(user, "Only a manager or admin can manage payslips");
  const doc = await Payroll.findById(id);
  if (!doc) throw fail("Payslip not found", 404);

  const payee = await assertPayee(doc.user);
  assertCanManage(user, payee);
  return doc;
};

const loadDraft = async (id, user) => {
  const doc = await loadForAdmin(id, user);
  if (doc.status !== DRAFT) throw fail("Only a draft payslip can be changed");
  return doc;
};

export const addLine = async (id, data = {}, user) => {
  const doc = await loadDraft(id, user);

  if (!["earning", "deduction"].includes(data.type)) throw fail("Select earning or deduction");
  const label = requireText(data.label, "Label", 100);
  const amount = toNumber(data.amount, "Amount", { min: 1 });

  if (data.type === "earning") {
    doc.earningLines.push({
      kind: data.kind === "bonus" ? EARNING_KIND.BONUS : EARNING_KIND.OTHER,
      label,
      amount,
      isManual: true,
    });
  } else {
    doc.deductionLines.push({ kind: DEDUCTION_KIND.OTHER, label, amount, isManual: true });
  }

  await doc.save();
  return getPayslip(doc._id, user);
};

export const removeLine = async (id, lineId, user) => {
  const doc = await loadDraft(id, user);

  const line = doc.earningLines.id(lineId) || doc.deductionLines.id(lineId);
  if (!line) throw fail("Line not found", 404);
  if (!line.isManual) {
    throw fail("Only lines added by hand can be removed. Regenerate the payroll to refresh calculated lines");
  }

  doc.earningLines.pull(lineId);
  doc.deductionLines.pull(lineId);
  await doc.save();
  return getPayslip(doc._id, user);
};

const approveDoc = async (doc, user, { force = false } = {}) => {
  if (doc.status !== DRAFT) throw fail("Only a draft payslip can be approved");
  if (!doc.structure) throw fail("This payslip has no salary structure");

  if (doc.attendance.notMarked > 0 && !force) {
    throw fail(`${doc.attendance.notMarked} day(s) have no attendance. Mark attendance first, or approve with the override`);
  }

  doc.recalculate();
  if (doc.shortfall > 0) {
    throw fail("Deductions are more than the earnings. Adjust the deductions before approving");
  }

  doc.status = APPROVED;
  doc.approvedAt = new Date();
  doc.approvedBy = user._id;
  await doc.save();

  for (const line of doc.deductionLines) {
    if (line.kind === DEDUCTION_KIND.ADVANCE && line.advance) {
      await applyAdvanceRecovery(line.advance, doc.periodKey, line.amount, doc._id);
    }
  }
  return doc;
};

export const approvePayslip = async (id, data = {}, user) => {
  const doc = await loadForAdmin(id, user);
  await approveDoc(doc, user, { force: data.force === true });
  return getPayslip(doc._id, user);
};

export const approvePeriod = async (data = {}, user) => {
  requireAdmin(user, "Only a manager or admin can approve payroll");
  const p = parsePeriod(data.period);

  const roleIds = await User.find({ role: { $in: manageableRoles(user) } }).distinct("_id");
  const drafts = await Payroll.find({ periodKey: p.key, status: DRAFT, user: { $in: roleIds } });
  if (drafts.length === 0) throw fail("There are no draft payslips to approve for this month");

  const result = { period: p.key, approved: 0, failed: [], locked: false };

  for (const doc of drafts) {
    try {
      await approveDoc(doc, user, { force: data.force === true });
      result.approved += 1;
    } catch (err) {
      const payee = await User.findById(doc.user).select("name");
      result.failed.push({ name: payee?.name || "Unknown", reason: err.message });
    }
  }

  if (data.lockAttendance === true && result.approved > 0 && p.key < currentPeriod()) {
    try {
      await lockMonth({ year: p.year, month: p.month }, user);
      result.locked = true;
    } catch {
      result.locked = false;
    }
  }

  return result;
};

export const payPayslip = async (id, data = {}, user) => {
  const doc = await loadForAdmin(id, user);
  if (doc.status !== APPROVED) throw fail("Only an approved payslip can be marked as paid");
  if (!SALARY_PAYMENT_METHODS.includes(data.method)) throw fail("Select a valid payment method");

  doc.status = PAID;
  doc.paidAt = new Date();
  doc.paidBy = user._id;
  doc.paymentMethod = data.method;
  doc.paymentReference = optionalText(data.reference, 100);
  await doc.save();
  return getPayslip(doc._id, user);
};

export const payPeriod = async (data = {}, user) => {
  requireAdmin(user, "Only a manager or admin can pay salaries");
  const p = parsePeriod(data.period);
  if (!SALARY_PAYMENT_METHODS.includes(data.method)) throw fail("Select a valid payment method");

  const roleIds = await User.find({ role: { $in: manageableRoles(user) } }).distinct("_id");
  const approved = await Payroll.find({ periodKey: p.key, status: APPROVED, user: { $in: roleIds } });
  if (approved.length === 0) throw fail("There are no approved payslips to pay for this month");

  const now = new Date();
  for (const doc of approved) {
    doc.status = PAID;
    doc.paidAt = now;
    doc.paidBy = user._id;
    doc.paymentMethod = data.method;
    doc.paymentReference = optionalText(data.reference, 100);
    await doc.save();
  }

  return { period: p.key, paid: approved.length };
};

export const cancelPayslip = async (id, data = {}, user) => {
  const doc = await loadForAdmin(id, user);
  if (![DRAFT, APPROVED].includes(doc.status)) throw fail("A paid or cancelled payslip cannot be cancelled");

  const reason = requireText(data.reason, "Cancellation reason", 300);
  if (doc.status === APPROVED) await reverseAdvanceRecoveries(doc._id);

  doc.status = CANCELLED;
  doc.cancelledAt = new Date();
  doc.cancelledBy = user._id;
  doc.cancelReason = reason;
  await doc.save();
  return getPayslip(doc._id, user);
};

export const reopenPayslip = async (id, user) => {
  const doc = await loadForAdmin(id, user);
  if (doc.status !== APPROVED) throw fail("Only an approved payslip can be reopened");

  await reverseAdvanceRecoveries(doc._id);
  doc.status = DRAFT;
  doc.approvedAt = null;
  doc.approvedBy = null;
  await doc.save();
  return getPayslip(doc._id, user);
};