import * as service from "./guests.service.js";


const send = (res, message, data) =>
  res.status(200).json({ success: true, message, data });


const handle = (callback) => (req, res, next) =>
  Promise.resolve(callback(req, res, next)).catch(next);


export const lookupGuest = handle(async (req, res) => {
  const result = await service.lookupGuestByPhone(req.query.phone);
  send(res, "Guest lookup completed", result);
});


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

export const createGuest = handle(async (req, res) => {
  const guest = await service.createGuest(req.body, req.user._id);
  res.status(201).json({ success: true, message: "Guest created successfully", data: { guest } });
});

export const updateGuestStatus = handle(async (req, res) => {
  const guest = await service.setGuestActive(req.params.id, req.body.isActive);
  send(res, "Guest status updated", { guest });
});

export const deleteGuest = handle(async (req, res) => {
  await service.deleteGuest(req.params.id);
  send(res, "Guest deleted successfully", {});
});