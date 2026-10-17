import * as service from "./guests.service.js";

// Same JSON shape as the rest of the app: { success, message, data }.
const send = (res, message, data) =>
  res.status(200).json({ success: true, message, data });

// Small local wrapper so async errors reach the error middleware.
const handle = (callback) => (req, res, next) =>
  Promise.resolve(callback(req, res, next)).catch(next);

// "Is this phone number a returning guest?"
export const lookupGuest = handle(async (req, res) => {
  const result = await service.lookupGuestByPhone(req.query.phone);
  send(res, "Guest lookup completed", result);
});

// Type-ahead suggestions for the booking form.
export const suggestGuests = handle(async (req, res) => {
  const guests = await service.suggestGuests(req.query.q);
  send(res, "Guests fetched successfully", { guests });
});

export const listGuests = handle(async (req, res) => {
  const result = await service.listGuests(req.query);
  send(res, "Guests fetched successfully", result);
});

export const getGuest = handle(async (req, res) => {
  const profile = await service.getGuestProfile(req.params.id);
  send(res, "Guest fetched successfully", profile);
});

export const updateGuest = handle(async (req, res) => {
  const guest = await service.updateGuest(req.params.id, req.body);
  send(res, "Guest updated successfully", { guest });
});

export const updateGuestFlags = handle(async (req, res) => {
  const guest = await service.setGuestFlags(req.params.id, req.body);
  send(res, "Guest updated successfully", { guest });
});