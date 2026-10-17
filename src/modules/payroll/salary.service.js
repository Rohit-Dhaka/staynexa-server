import SalaryStructure from "./salaryStructure.model.js";
import SalaryAdvance from "./salaryAdvance.model.js";
import PayrollSettings from "./payrollSettings.model.js";
import Payroll from "./payroll.model.js";
import User from "../users/users.model.js";
import { ROLES } from "../../constants/roles.js";
import { toDayKey } from "../../utils/dayKey.js";
import {
  ADVANCE_STATUS,
  PAYROLL_STATUS,
  PAY_DAYS_BASIS,
  SALARY_PAYMENT_METHODS,
} from "./payroll.constants.js";
import {
  fail,
  round2,
  requireDayKey,
  requirePeriod,
  requireText,
  optionalText,
  toNumber,
  pageParams,
} from "./payroll.validator.js";

export const PAYROLL_TRACKED_ROLES = [ROLES.STAFF, ROLES.MANAGER];
const ADMIN_ROLES = [ROLES.SUPER_ADMIN, ROLES.MANAGER];

export const isPayrollAdmin = (user) => ADMIN_ROLES.includes(user?.role);

export const requireAdmin = (user, message = "Only a manager or admin can do this") => {
  if (!isPayrollAdmin(user)) throw fail(message, 403);
};

export const assertCanManage = (user, payee) => {
  if (user.role === ROLES.MANAGER && payee.role !== ROLES.STAFF) {
    throw fail("Only a super admin can manage a manager's salary", 403);
  }
};

export const assertPayee = async (userId) => {
  const payee = await User.findById(userId).select("name email role isActive createdAt");
  if (!payee || !PAYROLL_TRACKED_ROLES.includes(payee.role)) throw fail("Staff member not found", 404);
  return payee;
};

const periodOf = (dayKey) => dayKey.slice(0, 7);

const nextPeriod = (periodKey) => {
  const [y, m] = periodKey.split("-").map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const buildBank = (bank = {}, current = {}) => {
  const merged = { ...current, ...bank };
  const digits = String(bank.accountNumber ?? merged.accountLast4 ?? "").replace(/\D/g, "");

  const ifsc = String(merged.ifsc || "").trim().toUpperCase();
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw fail("Enter a valid IFSC code");

  const upiId = String(merged.upiId || "").trim();
  if (upiId && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) throw fail("Enter a valid UPI ID");

  return {
    bankName: optionalText(merged.bankName, 80),
    accountHolder: optionalText(merged.accountHolder, 80),
    accountLast4: digits.slice(-4),
    ifsc,
    upiId,
  };
};

const structureFields = (data = {}, current = {}) => {
  const given = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  const merged = { ...current, ...given };

  const payDaysBasis = merged.payDaysBasis || PAY_DAYS_BASIS.CALENDAR;
  if (!Object.values(PAY_DAYS_BASIS).includes(payDaysBasis)) throw fail("Select a valid pay days basis");

  const rawAllowances = Array.isArray(merged.allowances) ? merged.allowances : [];
  if (rawAllowances.length > 20) throw fail("A salary structure can have at most 20 allowances");

  return {
    basic: toNumber(merged.basic, "Basic salary", { min: 0 }),
    allowances: rawAllowances.map((a) => ({
      name: requireText(a.name, "Allowance name", 60),
      amount: toNumber(a.amount, "Allowance amount", { min: 0 }),
    })),
    payDaysBasis,
    fixedDays: toNumber(merged.fixedDays ?? 30, "Fixed days", { min: 1, max: 31, integer: true }),
    overtimeRatePerHour: toNumber(merged.overtimeRatePerHour ?? 0, "Overtime rate", { min: 0 }),
    pfApplicable: Boolean(merged.pfApplicable),
    esiApplicable: Boolean(merged.esiApplicable),
    ptApplicable: Boolean(merged.ptApplicable),
    bank: buildBank(data.bank, current.bank || {}),
    note: optionalText(merged.note, 300),
  };
};

export const listCurrentStructures = async (user) => {
  requireAdmin(user);

  const roles = user.role === ROLES.MANAGER ? [ROLES.STAFF] : PAYROLL_TRACKED_ROLES;
  const people = await User.find({ role: { $in: roles }, isActive: true })
    .select("name email role profileImage")
    .sort({ name: 1 })
    .lean();

  const structures = await SalaryStructure.find({
    user: { $in: people.map((p) => p._id) },
    isActive: true,
  }).sort({ effectiveFrom: 1 });

  const today = toDayKey();
  const byUser = new Map();
  structures.forEach((s) => {
    const key = String(s.user);
    if (!byUser.has(key)) byUser.set(key, { current: null, upcoming: null });
    const entry = byUser.get(key);
    if (s.effectiveFrom <= today) entry.current = s;
    else if (!entry.upcoming) entry.upcoming = s;
  });

  return people.map((p) => ({
    user: p,
    current: byUser.get(String(p._id))?.current || null,
    upcoming: byUser.get(String(p._id))?.upcoming || null,
  }));
};

export const getStructureHistory = async (userId, user) => {
  requireAdmin(user);
  const payee = await assertPayee(userId);
  assertCanManage(user, payee);

  const history = await SalaryStructure.find({ user: payee._id }).sort({ effectiveFrom: -1 });
  return { user: payee, history };
};

export const createStructure = async (data = {}, user) => {
  requireAdmin(user, "Only a manager or admin can set salaries");

  const payee = await assertPayee(data.userId);
  if (!payee.isActive) throw fail("This staff member is deactivated");
  assertCanManage(user, payee);

  const effectiveFrom = requireDayKey(data.effectiveFrom, "Effective from");

  try {
    return await SalaryStructure.create({
      user: payee._id,
      effectiveFrom,
      ...structureFields(data),
      createdBy: user._id,
    });
  } catch (err) {
    if (err.code === 11000) throw fail("A salary revision already exists from that date", 409);
    throw err;
  }
};

export const updateStructure = async (id, data = {}, user) => {
  requireAdmin(user, "Only a manager or admin can edit salaries");

  const structure = await SalaryStructure.findById(id);
  if (!structure) throw fail("Salary structure not found", 404);

  const payee = await assertPayee(structure.user);
  assertCanManage(user, payee);

  const used = await Payroll.exists({
    structure: structure._id,
    status: { $in: [PAYROLL_STATUS.APPROVED, PAYROLL_STATUS.PAID] },
  });
  if (used) {
    throw fail("This salary revision was used in an approved payslip. Add a new revision instead", 409);
  }

  structure.set(structureFields(data, structure.toObject()));
  await structure.save();
  return structure;
};

export const deleteStructure = async (id, user) => {
  requireAdmin(user, "Only a manager or admin can remove salaries");

  const structure = await SalaryStructure.findById(id);
  if (!structure) throw fail("Salary structure not found", 404);

  const payee = await assertPayee(structure.user);
  assertCanManage(user, payee);

  if (await Payroll.exists({ structure: structure._id })) {
    throw fail("This salary revision is linked to payslips, so it cannot be removed", 409);
  }

  await structure.deleteOne();
  return structure;
};

export const getPayrollSettings = async (user) => {
  requireAdmin(user);
  return PayrollSettings.getSettings();
};

const applyNumbers = (target, source, rules) => {
  if (!source) return;
  Object.entries(rules).forEach(([key, [label, opts]]) => {
    if (source[key] !== undefined) target[key] = toNumber(source[key], label, opts);
  });
};

export const updatePayrollSettings = async (data = {}, user) => {
  if (user?.role !== ROLES.SUPER_ADMIN) throw fail("Only a super admin can change payroll rules", 403);

  const settings = await PayrollSettings.getSettings();

  if (data.pf) {
    if (data.pf.enabled !== undefined) settings.pf.enabled = Boolean(data.pf.enabled);
    if (data.pf.capOnCeiling !== undefined) settings.pf.capOnCeiling = Boolean(data.pf.capOnCeiling);
    applyNumbers(settings.pf, data.pf, {
      employeePercent: ["PF percent", { min: 0, max: 100 }],
      wageCeiling: ["PF wage ceiling", { min: 0 }],
    });
  }

  if (data.esi) {
    if (data.esi.enabled !== undefined) settings.esi.enabled = Boolean(data.esi.enabled);
    applyNumbers(settings.esi, data.esi, {
      employeePercent: ["ESI percent", { min: 0, max: 100 }],
      grossCeiling: ["ESI gross ceiling", { min: 0 }],
    });
  }

  if (data.professionalTax) {
    if (data.professionalTax.enabled !== undefined) {
      settings.professionalTax.enabled = Boolean(data.professionalTax.enabled);
    }
    applyNumbers(settings.professionalTax, data.professionalTax, {
      amount: ["Professional tax amount", { min: 0 }],
      minGross: ["Professional tax minimum gross", { min: 0 }],
    });
  }

  applyNumbers(settings, data, {
    overtimeMultiplier: ["Overtime multiplier", { min: 0, max: 10 }],
    lateLopUnits: ["Late deduction days", { min: 0, max: 1 }],
  });

  settings.updatedBy = user._id;
  await settings.save();
  return settings;
};

const populateAdvance = (query) => query.populate("user", "name email role").populate("createdBy", "name");

export const listAdvances = async (query = {}, user) => {
  const { userId, status } = query;
  const { page, limit } = pageParams(query);

  const filter = {};
  if (!isPayrollAdmin(user)) {
    filter.user = user._id;
  } else {
    if (userId) filter.user = userId;
    if (user.role === ROLES.MANAGER) {
      const staffIds = await User.find({ role: ROLES.STAFF }).distinct("_id");
      filter.user = userId ? { $in: staffIds.filter((id) => String(id) === String(userId)) } : { $in: staffIds };
    }
  }
  if (status) filter.status = status;

  const [items, total] = await Promise.all([
    populateAdvance(SalaryAdvance.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)),
    SalaryAdvance.countDocuments(filter),
  ]);

  return { items, total, page, pages: Math.ceil(total / limit) || 1 };
};

export const createAdvance = async (data = {}, user) => {
  requireAdmin(user, "Only a manager or admin can give salary advances");

  const payee = await assertPayee(data.userId);
  if (!payee.isActive) throw fail("This staff member is deactivated");
  assertCanManage(user, payee);

  const amount = toNumber(data.amount, "Advance amount", { min: 1 });
  const givenOn = data.givenOn ? requireDayKey(data.givenOn, "Given on") : toDayKey();
  if (givenOn > toDayKey()) throw fail("The advance date cannot be in the future");

  const installments = toNumber(data.installments ?? 1, "Installments", { min: 1, max: 36, integer: true });
  const firstRecoveryPeriod = data.firstRecoveryPeriod
    ? requirePeriod(data.firstRecoveryPeriod, "First recovery month")
    : nextPeriod(periodOf(givenOn));
  if (firstRecoveryPeriod < periodOf(givenOn)) {
    throw fail("Recovery cannot start before the month in which the advance was given");
  }

  const method = data.method || "cash";
  if (!SALARY_PAYMENT_METHODS.includes(method)) throw fail("Select a valid payment method");

  if (user.role !== ROLES.SUPER_ADMIN) {
    const structure = await SalaryStructure.getEffectiveFor(payee._id, toDayKey());
    if (structure) {
      const active = await SalaryAdvance.find({ user: payee._id, status: ADVANCE_STATUS.ACTIVE });
      const outstanding = active.reduce((sum, a) => sum + a.balanceAmount, 0);
      const limit = structure.grossMonthly * 2;
      if (outstanding + amount > limit) {
        throw fail(
          `Total outstanding advances cannot exceed two months' salary (₹${round2(limit)}). A super admin can approve a higher amount`
        );
      }
    }
  }

  const advance = await SalaryAdvance.create({
    user: payee._id,
    amount,
    givenOn,
    reason: optionalText(data.reason, 300),
    method,
    reference: optionalText(data.reference, 100),
    installments,
    firstRecoveryPeriod,
    createdBy: user._id,
  });

  return populateAdvance(SalaryAdvance.findById(advance._id));
};

const loadActiveAdvance = async (id, user) => {
  requireAdmin(user, "Only a manager or admin can manage salary advances");
  const advance = await SalaryAdvance.findById(id);
  if (!advance) throw fail("Salary advance not found", 404);
  if (advance.status !== ADVANCE_STATUS.ACTIVE) throw fail("This advance is no longer active");

  const payee = await assertPayee(advance.user);
  assertCanManage(user, payee);
  return advance;
};

export const updateAdvance = async (id, data = {}, user) => {
  const advance = await loadActiveAdvance(id, user);
  if (advance.recoveredAmount > 0 || advance.recoveries.length > 0) {
    throw fail("Recovery has already started, so this advance can no longer be edited");
  }

  if (data.installments !== undefined) {
    advance.installments = toNumber(data.installments, "Installments", { min: 1, max: 36, integer: true });
  }
  if (data.firstRecoveryPeriod !== undefined) {
    const period = requirePeriod(data.firstRecoveryPeriod, "First recovery month");
    if (period < periodOf(advance.givenOn)) {
      throw fail("Recovery cannot start before the month in which the advance was given");
    }
    advance.firstRecoveryPeriod = period;
  }
  if (data.reason !== undefined) advance.reason = optionalText(data.reason, 300);

  await advance.save();
  return populateAdvance(SalaryAdvance.findById(advance._id));
};

export const cancelAdvance = async (id, reason, user) => {
  const advance = await loadActiveAdvance(id, user);
  if (advance.recoveredAmount > 0) {
    throw fail("Part of this advance is already recovered, so it cannot be cancelled. Record a repayment instead");
  }

  advance.status = ADVANCE_STATUS.CANCELLED;
  advance.cancelReason = requireText(reason, "Cancellation reason", 300);
  await advance.save();
  return populateAdvance(SalaryAdvance.findById(advance._id));
};

export const repayAdvance = async (id, data = {}, user) => {
  const advance = await loadActiveAdvance(id, user);

  const amount = toNumber(data.amount, "Repayment amount", { min: 1 });
  if (amount > advance.balanceAmount) throw fail(`The remaining balance is only ₹${advance.balanceAmount}`);

  advance.recoveries.push({ periodKey: `manual-${toDayKey()}`, amount });
  advance.recoveredAmount = round2(advance.recoveredAmount + amount);
  await advance.save();
  return populateAdvance(SalaryAdvance.findById(advance._id));
};

export const dueAdvanceRecoveries = async (userId, periodKey) => {
  const advances = await SalaryAdvance.find({
    user: userId,
    status: ADVANCE_STATUS.ACTIVE,
    firstRecoveryPeriod: { $lte: periodKey },
  }).sort({ createdAt: 1 });

  return advances
    .filter((a) => !a.recoveries.some((r) => r.periodKey === periodKey))
    .map((advance) => ({ advance, amount: Math.min(advance.installmentAmount, advance.balanceAmount) }))
    .filter((row) => row.amount > 0);
};

export const applyAdvanceRecovery = async (advanceId, periodKey, amount, payrollId) => {
  const advance = await SalaryAdvance.findById(advanceId);
  if (!advance || advance.status === ADVANCE_STATUS.CANCELLED) return null;

  const applied = Math.min(amount, advance.balanceAmount);
  if (applied <= 0) return advance;

  advance.recoveries.push({ periodKey, amount: applied, payroll: payrollId });
  advance.recoveredAmount = round2(advance.recoveredAmount + applied);
  await advance.save();
  return advance;
};

export const reverseAdvanceRecoveries = async (payrollId) => {
  const advances = await SalaryAdvance.find({ "recoveries.payroll": payrollId });

  for (const advance of advances) {
    const reversed = advance.recoveries.filter((r) => String(r.payroll) === String(payrollId));
    const total = reversed.reduce((sum, r) => sum + r.amount, 0);

    advance.recoveries = advance.recoveries.filter((r) => String(r.payroll) !== String(payrollId));
    advance.recoveredAmount = Math.max(round2(advance.recoveredAmount - total), 0);
    if (advance.status === ADVANCE_STATUS.CLOSED && advance.recoveredAmount < advance.amount) {
      advance.status = ADVANCE_STATUS.ACTIVE;
    }
    await advance.save();
  }
};