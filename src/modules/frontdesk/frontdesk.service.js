import Booking from "../bookings/bookings.model.js";
import Room from "../rooms/rooms.model.js";
import ApiError from "../../utils/ApiError.js";
import {
  BOOKING_STATUS,
  PAYMENT_STATUS,
  ROOM_STATUS,
} from "../../constants/status.js";

const ROOM_POPULATE = { path: "room", select: "roomNumber floor status" };
const TYPE_POPULATE = { path: "roomType", select: "name basePrice capacity bedType" };
const POPULATE = [ROOM_POPULATE, TYPE_POPULATE];

const CHECKIN_ROOM_STATUSES = [ROOM_STATUS.AVAILABLE, ROOM_STATUS.RESERVED];

const startOfDay = (date = new Date()) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

const endOfDay = (date = new Date()) => {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
};

export const getOverview = async () => {
  const dayStart = startOfDay();
  const dayEnd = endOfDay();

  const [arrivals, departures, inHouse] = await Promise.all([
    Booking.find({
      status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] },
      checkIn: { $gte: dayStart, $lte: dayEnd },
    })
      .populate(POPULATE)
      .sort({ checkIn: 1 }),
    Booking.find({
      status: BOOKING_STATUS.CHECKED_IN,
      checkOut: { $gte: dayStart, $lte: dayEnd },
    })
      .populate(POPULATE)
      .sort({ checkOut: 1 }),
    Booking.find({ status: BOOKING_STATUS.CHECKED_IN })
      .populate(POPULATE)
      .sort({ checkOut: 1 }),
  ]);

  return {
    arrivals,
    departures,
    inHouse,
    counts: {
      arrivals: arrivals.length,
      departures: departures.length,
      inHouse: inHouse.length,
    },
  };
};

export const checkIn = async (bookingId) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new ApiError(404, "Booking not found");

  if (booking.status !== BOOKING_STATUS.CONFIRMED) {
    throw new ApiError(
      400,
      booking.status === BOOKING_STATUS.PENDING
        ? "Confirm the booking before check-in"
        : `A ${booking.status.replace("_", " ")} booking cannot be checked in`
    );
  }

  const today = startOfDay();

  if (startOfDay(booking.checkIn) > today) {
    throw new ApiError(400, "Check-in date has not arrived yet");
  }

  if (startOfDay(booking.checkOut) <= today) {
    throw new ApiError(400, "Check-out date has already passed for this booking");
  }

  const room = await Room.findById(booking.room);
  if (!room) throw new ApiError(404, "Room not found");

  if (!room.isActive) throw new ApiError(400, "Room is inactive");

  if (!CHECKIN_ROOM_STATUSES.includes(room.status)) {
    throw new ApiError(
      400,
      `Room ${room.roomNumber} is ${room.status.replace("_", " ")} and cannot be used for check-in`
    );
  }

  booking.status = BOOKING_STATUS.CHECKED_IN;
  booking.checkedInAt = new Date();
  await booking.save();

  room.status = ROOM_STATUS.OCCUPIED;
  await room.save();

  return booking.populate(POPULATE);
};

export const checkOut = async (bookingId, { settleDue = false } = {}) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new ApiError(404, "Booking not found");

  if (booking.status !== BOOKING_STATUS.CHECKED_IN) {
    throw new ApiError(
      400,
      `A ${booking.status.replace("_", " ")} booking cannot be checked out`
    );
  }

  const due = booking.totalAmount - booking.paidAmount;

  if (due > 0) {
    if (!settleDue) {
      throw new ApiError(
        400,
        `Payment pending: ₹${due} is still due. Collect it first or settle at check-out`
      );
    }
    booking.paidAmount = booking.totalAmount;
    booking.paymentStatus = PAYMENT_STATUS.PAID;
  }

  booking.status = BOOKING_STATUS.CHECKED_OUT;
  booking.checkedOutAt = new Date();
  await booking.save();

  await Room.findByIdAndUpdate(booking.room, { status: ROOM_STATUS.CLEANING });

  return booking.populate(POPULATE);
};