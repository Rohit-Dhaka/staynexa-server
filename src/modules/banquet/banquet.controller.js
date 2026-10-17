import * as banquet from "./banquet.service.js";
import { handle } from "../../utils/handle.js";

export const summary = handle(async () => ({ data: await banquet.getSummary() }));

export const calendar = handle(async (req) => ({ data: await banquet.getCalendar(req.query) }));

export const availability = handle(async (req) => ({ data: await banquet.checkAvailability(req.query) }));

export const listHalls = handle(async (req) => ({ data: await banquet.listHalls(req.query) }));

export const createHall = handle(
  async (req) => ({ data: await banquet.createHall(req.body, req.user), message: "Hall created successfully" }),
  201
);

export const updateHall = handle(async (req) => ({
  data: await banquet.updateHall(req.params.id, req.body, req.user),
  message: "Hall updated successfully",
}));

export const deleteHall = handle(async (req) => ({
  data: await banquet.deleteHall(req.params.id, req.user),
  message: "Hall removed successfully",
}));

export const listCatering = handle(async (req) => ({ data: await banquet.listCatering(req.query) }));

export const createCatering = handle(
  async (req) => ({
    data: await banquet.createCatering(req.body, req.user),
    message: "Catering package created successfully",
  }),
  201
);

export const updateCatering = handle(async (req) => ({
  data: await banquet.updateCatering(req.params.id, req.body, req.user),
  message: "Catering package updated successfully",
}));

export const deleteCatering = handle(async (req) => ({
  data: await banquet.deleteCatering(req.params.id, req.user),
  message: "Catering package removed successfully",
}));

// export const listBookings = handle(async (req) => ({ data: await banquet.listBookings(req.query) }));

// export const getBooking = handle(async (req) => ({ data: await banquet.getBooking(req.params.id) }));


export const listBookings = handle(async (req) => ({
  data: await banquet.listBookings(req.query, req.user)
}));

export const getBooking = handle(async (req) => ({
  data: await banquet.getBooking(req.params.id, req.user)
}));

export const createBooking = handle(async (req) => ({data: await banquet.createBooking(req.body, req.user),message: "Booking created successfully",}),201);

export const updateBooking = handle(async (req) => ({
  data: await banquet.updateBooking(req.params.id, req.body, req.user),
  message: "Booking updated successfully",
}));

export const confirmBooking = handle(async (req) => ({
  data: await banquet.confirmBooking(req.params.id, req.user),
  message: "Booking confirmed",
}));

export const cancelBooking = handle(async (req) => ({
  data: await banquet.cancelBooking(req.params.id, req.body, req.user),
  message: "Booking cancelled",
}));

export const completeBooking = handle(async (req) => ({
  data: await banquet.completeBooking(req.params.id, req.body, req.user),
  message: "Event marked as completed",
}));

export const addPayment = handle(
  async (req) => ({
    data: await banquet.addPayment(req.params.id, req.body, req.user),
    message: "Payment recorded successfully",
  }),
  201
);

export const voidPayment = handle(async (req) => ({
  data: await banquet.voidPayment(req.params.id, req.params.paymentId, req.body.reason, req.user),
  message: "Payment voided",
}));