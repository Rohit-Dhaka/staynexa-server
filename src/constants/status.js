export const ROOM_STATUS = Object.freeze({
  AVAILABLE: "available",
  OCCUPIED: "occupied",
  RESERVED: "reserved",
  CLEANING: "cleaning",
  MAINTENANCE: "maintenance",
  OUT_OF_ORDER: "out_of_order",
});

export const BOOKING_STATUS = Object.freeze({
  HOLD: "hold",
  PENDING: "pending",
  CONFIRMED: "confirmed",
  CHECKED_IN: "checked_in",
  CHECKED_OUT: "checked_out",
  CANCELLED: "cancelled",
  NO_SHOW: "no_show",
});



export const PAYMENT_STATUS = Object.freeze({
  UNPAID: "unpaid",
  PARTIAL: "partial",
  PAID: "paid",
  REFUNDED: "refunded",
});



export const BOOKING_SOURCE = {
  WALK_IN: "walk_in",
  PHONE: "phone",
  ONLINE: "online",
  OTA: "ota",
  AGENT: "agent",
};



export const ID_PROOF_TYPE = {
  AADHAAR: "aadhaar",
  PASSPORT: "passport",
  DRIVING_LICENSE: "driving_license",
  VOTER_ID: "voter_id",
  PAN: "pan",
  OTHER: "other",
};

export const PAYMENT_TYPE = {
  ADVANCE_BOOKING: "advance_booking",
  ADVANCE_CHECKIN: "advance_checkin",
  PARTIAL: "partial",
  FINAL: "final",
  SECURITY_DEPOSIT: "security_deposit",
  REFUND: "refund",
  DEPOSIT_REFUND: "deposit_refund",
};

export const PAYMENT_METHOD = {
  CASH: "cash",
  UPI: "upi",
  CARD: "card",
  BANK_TRANSFER: "bank_transfer",
  CHEQUE: "cheque",
  ONLINE: "online",
};

export const PAYMENT_RECORD_STATUS = {
  COMPLETED: "completed",
  PENDING: "pending",
  FAILED: "failed",
  VOIDED: "voided",
};

export const BILL_STATUS = {
  DRAFT: "draft",
  FINALIZED: "finalized",
  PAID: "paid",
  VOID: "void",
};

export const CHARGE_CATEGORY = {
  ROOM: "room",
  EXTRA_BED: "extra_bed",
  EARLY_CHECKIN: "early_checkin",
  LATE_CHECKOUT: "late_checkout",
  FOOD: "food",
  LAUNDRY: "laundry",
  MINIBAR: "minibar",
  SERVICE: "service",
  DAMAGE: "damage",
  ROOM_CHANGE: "room_change",
  OTHER: "other",
};

export const ATTENDANCE_STATUS = Object.freeze({
  PRESENT: "present",
  ABSENT: "absent",
  HALF_DAY: "half_day",
  PAID_LEAVE: "paid_leave",
  UNPAID_LEAVE: "unpaid_leave",
  WEEKLY_OFF: "weekly_off",
  HOLIDAY: "holiday",
});

export const ATTENDANCE_SOURCE = Object.freeze({
  MANUAL: "manual",
  SELF: "self",
  LEAVE: "leave",
  SYSTEM: "system",
});

export const LEAVE_TYPE = Object.freeze({
  CASUAL: "casual",
  SICK: "sick",
  PAID: "paid",
  UNPAID: "unpaid",
});

export const LEAVE_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  PARTIALLY_APPROVED: "partially_approved",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
});

export const LEAVE_DAY_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
});

export const LEAVE_DAY_PART = Object.freeze({
  FULL: "full",
  FIRST_HALF: "first_half",
  SECOND_HALF: "second_half",
});

export const HOLIDAY_TYPE = Object.freeze({
  PUBLIC: "public",
  COMPANY: "company",
  OPTIONAL: "optional",
});

export const ROOM_STATUS_LIST = Object.values(ROOM_STATUS);

