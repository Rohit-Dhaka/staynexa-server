export const BANQUET_STATUS = Object.freeze({
  TENTATIVE: "tentative",
  CONFIRMED: "confirmed",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
});

export const EVENT_TYPES = [
  "wedding",
  "reception",
  "engagement",
  "birthday",
  "anniversary",
  "corporate",
  "conference",
  "party",
  "other",
];

export const SETUP_STYLES = ["banquet", "theatre", "classroom", "u_shape", "cocktail", "boardroom", "other"];

export const PRICING_TYPES = ["per_hour", "per_event"];

export const MEAL_TYPES = ["breakfast", "lunch", "hi_tea", "dinner", "snacks", "beverages", "other"];

export const FOOD_TYPES = ["veg", "non_veg", "jain", "mixed"];

export const PAYMENT_TYPES = ["advance", "partial", "final", "refund"];

export const PAYMENT_METHODS = ["cash", "upi", "card", "bank_transfer", "cheque", "online"];

export const BANQUET_PAYMENT_STATUS = Object.freeze({
  UNPAID: "unpaid",
  PARTIAL: "partial",
  PAID: "paid",
  REFUNDED: "refunded",
});

export const BANQUET_DEFAULTS = Object.freeze({
  taxPercent: 18,
  advancePercent: 30,
  holdHours: 48,
});