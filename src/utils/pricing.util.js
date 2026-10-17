import { CHARGE_CATEGORY } from "../constants/status.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const HOTEL_POLICY = {
  checkInHour: 14,
  checkOutHour: 11,
  graceMinutes: 30,
  advancePercent: 25,
};

export const GST_ROOM_SLABS = [
  { upTo: 1000, percent: 0 },
  { upTo: 7500, percent: 5 },
  { upTo: Infinity, percent: 18 },
];

export const TIME_BASED_CHARGE_TIERS = [
  { upToHours: 2, percentOfRate: 25 },
  { upToHours: 4, percentOfRate: 50 },
  { upToHours: Infinity, percentOfRate: 100 },
];

export const startOfDay = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const calculateNights = (checkIn, checkOut) =>
  Math.round((startOfDay(checkOut) - startOfDay(checkIn)) / DAY_MS);

export const getRoomTaxPercent = (valuePerNight) =>
  GST_ROOM_SLABS.find((slab) => valuePerNight <= slab.upTo).percent;

export const getChargeTaxPercent = (category, roomValuePerNight) => {
  switch (category) {
    case CHARGE_CATEGORY.ROOM:
    case CHARGE_CATEGORY.EXTRA_BED:
    case CHARGE_CATEGORY.EARLY_CHECKIN:
    case CHARGE_CATEGORY.LATE_CHECKOUT:
    case CHARGE_CATEGORY.ROOM_CHANGE:
      return getRoomTaxPercent(roomValuePerNight);
    case CHARGE_CATEGORY.FOOD:
      return roomValuePerNight > 7500 ? 18 : 5;
    case CHARGE_CATEGORY.DAMAGE:
      return 0;
    default:
      return 18;
  }
};

export const calculateBookingPricing = ({ pricePerNight, nights, discountAmount = 0 }) => {
  const roomCharges = round2(pricePerNight * nights);
  const discount = Math.min(Math.max(discountAmount, 0), roomCharges);
  const taxPercent = getRoomTaxPercent(pricePerNight);
  const taxAmount = round2(((roomCharges - discount) * taxPercent) / 100);
  const totalAmount = Math.round(roomCharges - discount + taxAmount);
  return { roomCharges, discountAmount: round2(discount), taxPercent, taxAmount, totalAmount };
};

export const calculateAdvance = (totalAmount, percent = HOTEL_POLICY.advancePercent) =>
  Math.round((totalAmount * percent) / 100);

export const calculateTimeBasedCharge = (pricePerNight, hours) => {
  if (!hours || hours <= 0) return 0;
  const tier = TIME_BASED_CHARGE_TIERS.find((t) => hours <= t.upToHours);
  return round2((pricePerNight * tier.percentOfRate) / 100);
};

export const getLateCheckoutHours = (actualCheckOut, plannedCheckOut) => {
  const limit = new Date(plannedCheckOut);
  limit.setHours(HOTEL_POLICY.checkOutHour, HOTEL_POLICY.graceMinutes, 0, 0);
  const diffMinutes = (new Date(actualCheckOut) - limit) / 60000;
  return diffMinutes > 0 ? Math.ceil(diffMinutes / 60) : 0;
};

export const getEarlyCheckInHours = (actualCheckIn, plannedCheckIn) => {
  const standard = new Date(plannedCheckIn);
  standard.setHours(HOTEL_POLICY.checkInHour, 0, 0, 0);
  const diffMinutes = (standard - new Date(actualCheckIn)) / 60000;
  return diffMinutes > 0 ? Math.ceil(diffMinutes / 60) : 0;
};