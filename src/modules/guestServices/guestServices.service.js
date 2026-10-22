import GuestRequest, {
  REQUEST_PRIORITIES,
  REQUEST_STATUSES,
  REQUEST_TYPES,
} from "./guestServices.model.js";
import Booking from "../bookings/bookings.model.js";

import Guest from "../guests/guests.model.js";
import ApiError from "../../utils/ApiError.js";
import { BOOKING_STATUS } from "../../constants/status.js";
import { getPagination, buildPaginationMeta } from "../../utils/pagination.js";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const POPULATE = [
  { path: "room", select: "roomNumber" },
  {
    path: "booking",
    select: "bookingNumber guestDetails.name guestDetails.phone",
  },
];

const findOrThrow = async (id) => {
  const doc = await GuestRequest.findById(id);
  if (!doc) throw new ApiError(404, "Request not found");
  return doc;
};

export const createRequest = async (data = {}, userId) => {
  const bookingNumber = String(data.bookingNumber || "").trim();
  if (!bookingNumber) throw new ApiError(400, "Booking number is required");

  const description = String(data.description || "").trim();
  if (!description) throw new ApiError(400, "Describe the request");

  const type = data.type || "other";
  if (!REQUEST_TYPES.includes(type))
    throw new ApiError(400, "Invalid request type");

  const priority = data.priority || "normal";
  if (!REQUEST_PRIORITIES.includes(priority)) {
    throw new ApiError(400, "Invalid priority");
  }

  const booking = await Booking.findOne({ bookingNumber });
  if (!booking) throw new ApiError(404, "Booking not found");

  const blocked = [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].filter(
    Boolean,
  );
  if (blocked.includes(booking.status)) {
    throw new ApiError(
      400,
      "This booking is cancelled, so no request can be added",
    );
  }

  const guest = await Guest.findOne({
    phone: booking.guestDetails?.phone,
  }).select("_id");
  const charge = Number(data.charge) || 0;
  if (charge < 0) throw new ApiError(400, "Charge cannot be negative");

  const doc = await GuestRequest.create({
    booking: booking._id,
    room: booking.room,
    guest: guest?._id || null,
    type,
    description,
    priority,
    assignedToName: String(data.assignedToName || "").trim(),
    charge,
    notes: String(data.notes || "").trim(),
    requestedBy: userId,
  });

  return GuestRequest.findById(doc._id).populate(POPULATE).lean();
};

export const listRequests = async (query = {}) => {
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;
  if (query.priority) filter.priority = query.priority;

  if (query.search?.trim()) {
    const regex = { $regex: escapeRegex(query.search.trim()), $options: "i" };
    filter.$or = [
      { requestNumber: regex },
      { description: regex },
      { assignedToName: regex },
    ];
  }

  const { page, limit, skip } = getPagination(query);

  const [items, total] = await Promise.all([
    GuestRequest.find(filter)
      .populate(POPULATE)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    GuestRequest.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
};

export const getRequestSummary = async () => {
  const rows = await GuestRequest.aggregate([
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const summary = { pending: 0, in_progress: 0, done: 0, cancelled: 0 };
  rows.forEach((row) => {
    summary[row._id] = row.count;
  });
  return summary;
};

export const updateRequest = async (id, data = {}) => {
  const doc = await findOrThrow(id);

  if (data.description !== undefined) {
    const description = String(data.description).trim();
    if (!description) throw new ApiError(400, "Describe the request");
    doc.description = description;
  }
  if (data.type !== undefined) {
    if (!REQUEST_TYPES.includes(data.type))
      throw new ApiError(400, "Invalid request type");
    doc.type = data.type;
  }
  if (data.priority !== undefined) {
    if (!REQUEST_PRIORITIES.includes(data.priority))
      throw new ApiError(400, "Invalid priority");
    doc.priority = data.priority;
  }
  if (data.assignedToName !== undefined)
    doc.assignedToName = String(data.assignedToName).trim();
  if (data.notes !== undefined) doc.notes = String(data.notes).trim();
  if (data.charge !== undefined) {
    const charge = Number(data.charge);
    if (Number.isNaN(charge) || charge < 0)
      throw new ApiError(400, "Invalid charge");
    doc.charge = charge;
  }

  await doc.save();
  return GuestRequest.findById(id).populate(POPULATE).lean();
};

export const setRequestStatus = async (id, status) => {
  if (!REQUEST_STATUSES.includes(status))
    throw new ApiError(400, "Invalid status");

  const doc = await findOrThrow(id);
  doc.status = status;
  doc.completedAt = status === "done" ? new Date() : null;

  await doc.save();
  return GuestRequest.findById(id).populate(POPULATE).lean();
};

export const deleteRequest = async (id) => {
  const doc = await findOrThrow(id);
  await doc.deleteOne();
  return { _id: id };
};

export const createMyRequest = async (data = {}, userId) => {
  const bookingNumber = String(data.bookingNumber || "").trim();
  const description = String(data.description || "").trim();
  const type = data.type || "other";

  if (!bookingNumber) {
    throw new ApiError(400, "Booking number is required");
  }

  if (!description) {
    throw new ApiError(400, "Describe the request");
  }

  if (description.length > 500) {
    throw new ApiError(400, "Description cannot exceed 500 characters");
  }

  if (!REQUEST_TYPES.includes(type)) {
    throw new ApiError(400, "Invalid request type");
  }

  const booking = await Booking.findOne({
    bookingNumber,
    createdBy: userId,
  });

  if (!booking) {
    throw new ApiError(404, "Your booking was not found");
  }

  const blocked = [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.NO_SHOW].filter(
    Boolean,
  );

  if (blocked.includes(booking.status)) {
    throw new ApiError(
      400,
      "This booking is cancelled, so no request can be added",
    );
  }

  const guest = await Guest.findOne({
    phone: booking.guestDetails?.phone,
  }).select("_id");


  const doc = await GuestRequest.create({
    booking: booking._id,
    room: booking.room || null,
    guest: guest?._id || null,
    type,
    description,
    priority: "normal",
    status: "pending",
    charge: 0,
    requestedBy: userId,
  });

  return GuestRequest.findById(doc._id).populate(POPULATE).lean();
};

export const listMyRequests = async (userId) => {
  return GuestRequest.find({
    requestedBy: userId,
  })
    .populate(POPULATE)
    .sort({ createdAt: -1 })
    .lean();
};

export const cancelMyRequest = async (id, userId) => {
  const doc = await GuestRequest.findOne({
    _id: id,
    requestedBy: userId,
  });

  if (!doc) {
    throw new ApiError(404, "Your service request was not found");
  }

  if (doc.status !== "pending") {
    throw new ApiError(409, "Only pending requests can be cancelled");
  }

  doc.status = "cancelled";
  doc.completedAt = null;

  await doc.save();

  return GuestRequest.findById(doc._id).populate(POPULATE).lean();
};
