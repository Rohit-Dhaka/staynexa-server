import { isValidDayKey } from "../../utils/dayKey.js";

export const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const requireDayKey = (value, label = "Date") => {
  if (!isValidDayKey(value)) throw fail(`${label} must be in YYYY-MM-DD format`);
  return value;
};

export const requirePeriod = (value, label = "Period") => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value))) throw fail(`${label} must be in YYYY-MM format`);
  return String(value);
};

export const requireText = (value, label, max = 200) => {
  const text = String(value ?? "").trim();
  if (!text) throw fail(`${label} is required`);
  if (text.length > max) throw fail(`${label} cannot exceed ${max} characters`);
  return text;
};

export const optionalText = (value, max = 300) => String(value ?? "").trim().slice(0, max);

export const toNumber = (value, label, { min = 0, max = Infinity, integer = false } = {}) => {
  const n = Number(value);
  if (value === "" || value === null || value === undefined || Number.isNaN(n)) {
    throw fail(`${label} must be a number`);
  }
  if (integer && !Number.isInteger(n)) throw fail(`${label} must be a whole number`);
  if (n < min) throw fail(`${label} must be at least ${min}`);
  if (n > max) throw fail(`${label} cannot exceed ${max}`);
  return n;
};

export const pageParams = (query = {}, defaultLimit = 20) => ({
  page: Math.max(Number(query.page) || 1, 1),
  limit: Math.min(Math.max(Number(query.limit) || defaultLimit, 1), 100),
});