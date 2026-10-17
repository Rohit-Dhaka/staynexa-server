const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const startOfDay = (date = new Date()) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const endOfDay = (date = new Date()) => {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
};

export const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

export const isValidDate = (value) => {
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
};

export const calculateNights = (checkIn, checkOut) => {
  const diff = startOfDay(checkOut) - startOfDay(checkIn);
  return Math.max(Math.round(diff / MS_PER_DAY), 0);
};

export const isOverlapping = (startA, endA, startB, endB) =>
  new Date(startA) < new Date(endB) && new Date(endA) > new Date(startB);