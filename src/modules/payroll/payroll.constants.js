export const PAYROLL_STATUS = Object.freeze({
  DRAFT: "draft",
  APPROVED: "approved",
  PAID: "paid",
  CANCELLED: "cancelled",
});

export const PAY_DAYS_BASIS = Object.freeze({
  CALENDAR: "calendar",
  FIXED: "fixed",
});

export const EARNING_KIND = Object.freeze({
  BASIC: "basic",
  ALLOWANCE: "allowance",
  OVERTIME: "overtime",
  BONUS: "bonus",
  OTHER: "other",
});

export const DEDUCTION_KIND = Object.freeze({
  PF: "pf",
  ESI: "esi",
  PROFESSIONAL_TAX: "professional_tax",
  ADVANCE: "advance",
  OTHER: "other",
});

export const ADVANCE_STATUS = Object.freeze({
  ACTIVE: "active",
  CLOSED: "closed",
  CANCELLED: "cancelled",
});

export const SALARY_PAYMENT_METHODS = ["bank_transfer", "upi", "cash", "cheque"];