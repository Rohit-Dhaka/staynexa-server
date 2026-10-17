import * as bookings from "./bookings.service.js";
import * as lifecycle from "./bookingLifecycle.service.js";
import * as stay from "./bookingStay.service.js";
import { handle } from "../../utils/handle.js";

export const checkAvailability = handle(async (req) => ({
  data: await bookings.searchAvailability(req.query),
}));

export const getBookings = handle(async (req) => ({
  data: await bookings.listBookings(req.query, req.user),
}));

export const getBooking = handle(async (req) => ({
  data: await bookings.getBookingById(req.params.id, req.user),
}));

export const createBooking = handle(
  async (req) => ({
    data: await bookings.createBooking(req.body, req.user),
    message: "Booking ban gayi",
  }),
  201
);

export const createHold = handle(
  async (req) => ({
    data: await bookings.createHold(req.body, req.user),
    message: "Room hold ho gaya",
  }),
  201
);

export const convertHold = handle(async (req) => ({
  data: await bookings.convertHold(req.params.id, req.body, req.user),
  message: "Hold booking mein badal gaya",
}));

export const extendHold = handle(async (req) => ({
  data: await bookings.extendHold(req.params.id, req.body, req.user),
  message: "Hold ka time badh gaya",
}));

export const updateBooking = handle(async (req) => ({
  data: await bookings.updateBooking(req.params.id, req.body, req.user),
  message: "Booking update ho gayi",
}));

export const checkIn = handle(async (req) => ({
  data: await lifecycle.checkInBooking(req.params.id, req.body, req.user),
  message: "Check-in ho gaya",
}));

export const getCancelQuote = handle(async (req) => ({
  data: await lifecycle.getCancellationQuote(req.params.id),
}));

export const cancel = handle(async (req) => ({
  data: await lifecycle.cancelBooking(req.params.id, req.body, req.user),
  message: "Booking cancel ho gayi",
}));

export const noShow = handle(async (req) => ({
  data: await lifecycle.markNoShow(req.params.id, req.body, req.user),
  message: "No-show mark ho gaya",
}));

export const getCheckoutSummary = handle(async (req) => ({
  data: await stay.getCheckoutSummary(req.params.id, req.query, req.user),
}));

export const checkOut = handle(async (req) => ({
  data: await stay.checkOutBooking(req.params.id, req.body, req.user),
  message: "Check-out ho gaya",
}));

export const extend = handle(async (req) => ({
  data: await stay.extendStay(req.params.id, req.body, req.user),
  message: "Stay extend ho gaya",
}));

export const changeRoom = handle(async (req) => ({
  data: await stay.changeRoom(req.params.id, req.body, req.user),
  message: "Room change ho gaya",
}));