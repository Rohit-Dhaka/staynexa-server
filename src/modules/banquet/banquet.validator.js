import { isValidDayKey } from "../../utils/dayKey.js";

export const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const toMinutes = (value) => {
  if (!TIME_REGEX.test(String(value))) throw fail("Time must be in HH:MM format, for example 18:30");
  const [h, m] = String(value).split(":").map(Number);
  return h * 60 + m;
};

export const requireDayKey = (value, label = "Date") => {
  if (!isValidDayKey(value)) throw fail(`${label} must be in YYYY-MM-DD format`);
  return value;
};

export const requireText = (value, label, max = 200) => {
  const text = String(value ?? "").trim();
  if (!text) throw fail(`${label} is required`);
  if (text.length > max) throw fail(`${label} cannot exceed ${max} characters`);
  return text;
};

export const optionalText = (value, max = 500) => String(value ?? "").trim().slice(0, max);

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

export const cleanList = (value, maxItems = 50, maxLength = 100) =>
  Array.isArray(value)
    ? [...new Set(value.map((item) => String(item).trim()).filter(Boolean))]
        .slice(0, maxItems)
        .map((item) => item.slice(0, maxLength))
    : [];