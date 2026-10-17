const pad = (n) => String(n).padStart(2, "0");

export const toDayKey = (value = new Date()) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const fromDayKey = (key) => {
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const isValidDayKey = (key) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(key)) && toDayKey(fromDayKey(key)) === key;