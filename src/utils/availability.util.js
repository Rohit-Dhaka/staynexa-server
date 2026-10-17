import Booking from "../modules/bookings/bookings.model.js";
import Room from "../modules/rooms/rooms.model.js";
import { BOOKING_STATUS } from "../constants/status.js";

const BLOCKING_STATUSES = [
  BOOKING_STATUS.PENDING,
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.CHECKED_IN,
];

export const blockingClause = (now = new Date()) => ({
  $or: [
    { status: { $in: BLOCKING_STATUSES } },
    { status: BOOKING_STATUS.HOLD, holdExpiresAt: { $gt: now } },
  ],
});

const overlapQuery = (checkIn, checkOut) => ({
  ...blockingClause(),
  checkIn: { $lt: new Date(checkOut) },
  checkOut: { $gt: new Date(checkIn) },
});

export const findConflictingBookings = (roomId, checkIn, checkOut, excludeBookingId = null) => {
  const query = { ...overlapQuery(checkIn, checkOut), room: roomId };
  if (excludeBookingId) query._id = { $ne: excludeBookingId };
  return Booking.find(query).select(
    "bookingNumber checkIn checkOut status holdExpiresAt guestDetails.name"
  );
};

export const isRoomAvailable = async (roomId, checkIn, checkOut, excludeBookingId = null) => {
  const query = { ...overlapQuery(checkIn, checkOut), room: roomId };
  if (excludeBookingId) query._id = { $ne: excludeBookingId };
  const clash = await Booking.exists(query);
  return !clash;
};

export const getAvailableRooms = async ({
  checkIn,
  checkOut,
  roomTypeId = null,
  excludeRoomStatuses = [],
}) => {
  const bookedRoomIds = await Booking.distinct("room", overlapQuery(checkIn, checkOut));

  const filter = { isActive: true, _id: { $nin: bookedRoomIds } };
  if (roomTypeId) filter.roomType = roomTypeId;
  if (excludeRoomStatuses.length) filter.status = { $nin: excludeRoomStatuses };

  return Room.find(filter)
    .populate("roomType", "name basePrice capacity bedType amenities")
    .sort({ floor: 1, roomNumber: 1 });
};

export const getAvailabilitySummary = async (params) => {
  const rooms = await getAvailableRooms(params);
  const grouped = new Map();

  rooms.forEach((room) => {
    if (!room.roomType) return; 
    const typeId = String(room.roomType._id);
    if (!grouped.has(typeId)) {
      grouped.set(typeId, { roomType: room.roomType, availableCount: 0, rooms: [] });
    }
    const entry = grouped.get(typeId);
    entry.availableCount += 1;
    entry.rooms.push({ _id: room._id, roomNumber: room.roomNumber, floor: room.floor });
  });

  return Array.from(grouped.values());
};