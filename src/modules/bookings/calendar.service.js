import Booking from "./bookings.model.js";
import Room from "../rooms/rooms.model.js";
import RoomType from "../rooms/roomType.model.js";
import { BOOKING_STATUS } from "../../constants/status.js";
import { blockingClause } from "../../utils/availability.util.js";
import { startOfDay, round2 } from "../../utils/pricing.util.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 62;

const BOOKING_FIELDS =
  "bookingNumber status room roomType checkIn checkOut checkedOutAt holdExpiresAt nights adults children pricePerNight totalAmount paidAmount refundedAmount paymentStatus source guestDetails.name guestDetails.phone";

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const pad = (n) => String(n).padStart(2, "0");

export const dateKey = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};

const dayDiff = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);

const parseDay = (value, label) => {
  let d;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, day] = value.split("-").map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = new Date(value);
  }
  if (!value || Number.isNaN(d.getTime()))
    throw fail(`${label} date valid nahi hai`);
  return startOfDay(d);
};

const buildRange = (from, to, maxDays = MAX_RANGE_DAYS) => {
  const start = parseDay(from, "From");
  const last = parseDay(to, "To");
  const total = dayDiff(start, last) + 1;
  if (total < 1) throw fail("To date, From date ke baad honi chahiye");
  if (total > maxDays)
    throw fail(`Ek baar mein maximum ${maxDays} din dekh sakte ho`);
  const days = Array.from({ length: total }, (_, i) => addDays(start, i));
  return { start, endExclusive: addDays(start, total), days, total };
};

const effectiveOut = (b) => {
  const planned = startOfDay(b.checkOut);
  if (b.status !== BOOKING_STATUS.CHECKED_OUT || !b.checkedOutAt)
    return planned;
  const actual = startOfDay(b.checkedOutAt);
  const minOut = addDays(startOfDay(b.checkIn), 1);
  const out = actual > minOut ? actual : minOut;
  return out < planned ? out : planned;
};

const balanceOf = (b) =>
  Math.max(b.totalAmount - b.paidAmount + (b.refundedAmount || 0), 0);

const statusFilter = (includeCheckedOut) => {
  const base = blockingClause();
  if (!includeCheckedOut) return base;
  return { $or: [...base.$or, { status: BOOKING_STATUS.CHECKED_OUT }] };
};

const fetchBookings = (start, endExclusive, includeCheckedOut, extra = {}) =>
  Booking.find({
    ...statusFilter(includeCheckedOut),
    checkIn: { $lt: endExclusive },
    checkOut: { $gt: start },
    ...extra,
  })
    .select(BOOKING_FIELDS)
    .lean();

const buildDailyStats = (bookings, days, totalRooms) => {
  const stats = days.map((d) => ({
    date: dateKey(d),
    arrivals: 0,
    departures: 0,
    occupied: 0,
    held: 0,
    roomRevenue: 0,
  }));
  const index = new Map(stats.map((s, i) => [s.date, i]));
  const rangeStart = days[0];

  bookings.forEach((b) => {
    const inDay = startOfDay(b.checkIn);
    const outDay = effectiveOut(b);
    const isHold = b.status === BOOKING_STATUS.HOLD;

    const a = index.get(dateKey(inDay));
    if (a !== undefined) stats[a].arrivals += 1;
    const d = index.get(dateKey(outDay));
    if (d !== undefined) stats[d].departures += 1;

    const from = Math.max(dayDiff(rangeStart, inDay), 0);
    const to = Math.min(dayDiff(rangeStart, outDay), days.length);
    for (let i = from; i < to; i += 1) {
      stats[i].occupied += 1;
      if (isHold) stats[i].held += 1;
      else stats[i].roomRevenue += b.pricePerNight;
    }
  });

  return stats.map((s) => ({
    ...s,
    available: Math.max(totalRooms - s.occupied, 0),
    occupancyPercent: totalRooms ? round2((s.occupied / totalRooms) * 100) : 0,
    roomRevenue: round2(s.roomRevenue),
  }));
};

export const getMonthCalendar = async ({ year, month }) => {
  const y = Number(year);
  const m = Number(month);
  if (!y || !m || m < 1 || m > 12) throw fail("Year aur month valid nahi hain");

  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 1);
  const total = dayDiff(start, end);
  const days = Array.from({ length: total }, (_, i) => addDays(start, i));

  const [totalRooms, bookings] = await Promise.all([
    Room.countDocuments({ isActive: true }),
    fetchBookings(start, end, true),
  ]);

  const stats = buildDailyStats(bookings, days, totalRooms);

  const occupiedNights = stats.reduce((sum, s) => sum + s.occupied, 0);
  const heldNights = stats.reduce((sum, s) => sum + s.held, 0);
  const soldNights = occupiedNights - heldNights;
  const revenue = round2(stats.reduce((sum, s) => sum + s.roomRevenue, 0));
  const availableNights = totalRooms * total;

  return {
    year: y,
    month: m,
    firstWeekday: start.getDay(),
    totalRooms,
    days: stats,
    summary: {
      occupiedNights,
      heldNights,
      averageOccupancyPercent: availableNights
        ? round2((occupiedNights / availableNights) * 100)
        : 0,
      roomRevenue: revenue,
      adr: soldNights ? round2(revenue / soldNights) : 0,
      revPar: availableNights ? round2(revenue / availableNights) : 0,
      arrivals: stats.reduce((sum, s) => sum + s.arrivals, 0),
      departures: stats.reduce((sum, s) => sum + s.departures, 0),
    },
  };
};

export const getTimeline = async ({ from, to, roomType, floor }) => {
  const range = buildRange(from, to);

  const roomFilter = { isActive: true };
  if (roomType) roomFilter.roomType = roomType;
  if (floor !== undefined && floor !== "") roomFilter.floor = Number(floor);

  const rooms = await Room.find(roomFilter)
    .populate("roomType", "name")
    .sort({ floor: 1, roomNumber: 1 })
    .lean();

  const bookings = await fetchBookings(range.start, range.endExclusive, true, {
    room: { $in: rooms.map((r) => r._id) },
  });

  const byRoom = new Map();
  bookings.forEach((b) => {
    const key = String(b.room);
    if (!byRoom.has(key)) byRoom.set(key, []);
    byRoom.get(key).push(b);
  });

  const toBar = (b) => {
    const rawStart = dayDiff(range.start, b.checkIn);
    const rawEnd = dayDiff(range.start, effectiveOut(b));
    const startOffset = Math.max(rawStart, 0);
    const endOffset = Math.min(rawEnd, range.total);
    return {
      _id: b._id,
      bookingNumber: b.bookingNumber,
      status: b.status,
      holdExpiresAt: b.holdExpiresAt || null,
      guestName: b.guestDetails?.name || "",
      guestPhone: b.guestDetails?.phone || "",
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      nights: b.nights,
      adults: b.adults,
      children: b.children,
      source: b.source,
      paymentStatus: b.paymentStatus,
      totalAmount: b.totalAmount,
      balanceAmount: b.status === BOOKING_STATUS.HOLD ? 0 : balanceOf(b),
      startOffset,
      span: Math.max(endOffset - startOffset, 1),
      startsBeforeRange: rawStart < 0,
      endsAfterRange: rawEnd > range.total,
    };
  };

  return {
    from: dateKey(range.start),
    to: dateKey(range.days[range.total - 1]),
    days: range.days.map(dateKey),
    daily: buildDailyStats(bookings, range.days, rooms.length),
    rooms: rooms.map((r) => ({
      _id: r._id,
      roomNumber: r.roomNumber,
      floor: r.floor,
      status: r.status,
      roomType: r.roomType
        ? { _id: r.roomType._id, name: r.roomType.name }
        : null,
      bookings: (byRoom.get(String(r._id)) || [])
        .sort((a, b) => new Date(a.checkIn) - new Date(b.checkIn))
        .map(toBar),
    })),
  };
};

export const getDayView = async ({ date } = {}) => {
  const day = parseDay(date || new Date(), "Date");
  const next = addDays(day, 1);
  const today = startOfDay(new Date());
  const isPastDay = day < today;
  const dayKey = dateKey(day);

  const [totalRooms, bookings, allRooms] = await Promise.all([
    Room.countDocuments({ isActive: true }),
    Booking.find({
      ...statusFilter(true),
      checkIn: { $lt: next },
      checkOut: { $gte: day },
    })
      .select(BOOKING_FIELDS)
      .populate("room", "roomNumber floor")
      .populate("roomType", "name")
      .lean(),
    Room.find({ isActive: true })
      .populate("roomType", "name")
      .sort({ floor: 1, roomNumber: 1 })
      .lean(),
  ]);

  const brief = (b) => ({
    _id: b._id,
    bookingNumber: b.bookingNumber,
    status: b.status,
    holdExpiresAt: b.holdExpiresAt || null,
    guestName: b.guestDetails?.name || "",
    guestPhone: b.guestDetails?.phone || "",
    room: b.room?.roomNumber,
    floor: b.room?.floor,
    roomType: b.roomType?.name,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    nights: b.nights,
    adults: b.adults,
    children: b.children,
    paymentStatus: b.paymentStatus,
    balanceAmount: b.status === BOOKING_STATUS.HOLD ? 0 : balanceOf(b),
  });

  const arrived = [BOOKING_STATUS.CHECKED_IN, BOOKING_STATUS.CHECKED_OUT];
  const arrivals = bookings.filter(
    (b) => dateKey(startOfDay(b.checkIn)) === dayKey,
  );
  const departures = bookings.filter(
    (b) => dateKey(effectiveOut(b)) === dayKey,
  );
  const staying = bookings.filter(
    (b) =>
      startOfDay(b.checkIn) <= day &&
      effectiveOut(b) > day &&
      (isPastDay || b.status !== BOOKING_STATUS.CHECKED_OUT),
  );

  const occupiedRoomIds = new Set(staying.map((b) => String(b.room?._id)));
  const availableRooms = allRooms
    .filter((r) => !occupiedRoomIds.has(String(r._id)))
    .map((r) => ({
      _id: r._id,
      roomNumber: r.roomNumber,
      floor: r.floor,
      status: r.status,
      roomType: r.roomType?.name,
    }));

  let overdue = [];
  if (dayKey === dateKey(today)) {
    const rows = await Booking.find({
      status: BOOKING_STATUS.CHECKED_IN,
      checkOut: { $lt: day },
    })
      .select(BOOKING_FIELDS)
      .populate("room", "roomNumber floor")
      .populate("roomType", "name")
      .lean();
    overdue = rows.map(brief);
  }

  return {
    date: dayKey,
    summary: {
      totalRooms,
      occupied: staying.length,
      available: Math.max(totalRooms - staying.length, 0),
      occupancyPercent: totalRooms
        ? round2((staying.length / totalRooms) * 100)
        : 0,
      holds: staying.filter((b) => b.status === BOOKING_STATUS.HOLD).length,
      arrivalsExpected: arrivals.filter((b) => !arrived.includes(b.status))
        .length,
      arrivalsDone: arrivals.filter((b) => arrived.includes(b.status)).length,
      departuresExpected: departures.filter(
        (b) => b.status !== BOOKING_STATUS.CHECKED_OUT,
      ).length,
      departuresDone: departures.filter(
        (b) => b.status === BOOKING_STATUS.CHECKED_OUT,
      ).length,
      overdue: overdue.length,
    },
    arrivals: arrivals.map(brief),
    departures: departures.map(brief),
    inHouse: staying
      .filter((b) => b.status === BOOKING_STATUS.CHECKED_IN)
      .map(brief),
    overdue,
    availableRooms,
  };
};

export const getAvailabilityGrid = async ({ from, to, roomType }) => {
  const range = buildRange(from, to);

  const typeFilter = { isActive: true };
  if (roomType) typeFilter._id = roomType;

  const [types, counts, bookings] = await Promise.all([
    RoomType.find(typeFilter).sort({ name: 1 }).lean(),
    Room.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: "$roomType", count: { $sum: 1 } } },
    ]),
    fetchBookings(range.start, range.endExclusive, false),
  ]);

  const totalByType = new Map(counts.map((c) => [String(c._id), c.count]));
  const bookedByType = new Map(
    types.map((t) => [String(t._id), Array(range.total).fill(0)]),
  );

  bookings.forEach((b) => {
    const arr = bookedByType.get(String(b.roomType));
    if (!arr) return;
    const from = Math.max(dayDiff(range.start, b.checkIn), 0);
    const to = Math.min(dayDiff(range.start, b.checkOut), range.total);
    for (let i = from; i < to; i += 1) arr[i] += 1;
  });

  return {
    from: dateKey(range.start),
    to: dateKey(range.days[range.total - 1]),
    days: range.days.map(dateKey),
    rows: types.map((t) => {
      const total = totalByType.get(String(t._id)) || 0;
      const booked = bookedByType.get(String(t._id));
      return {
        roomType: { _id: t._id, name: t.name, basePrice: t.basePrice },
        totalRooms: total,
        days: range.days.map((d, i) => ({
          date: dateKey(d),
          booked: booked[i],
          available: Math.max(total - booked[i], 0),
          soldOut: total > 0 && booked[i] >= total,
        })),
      };
    }),
  };
};
