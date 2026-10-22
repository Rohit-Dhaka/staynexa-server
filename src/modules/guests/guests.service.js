import mongoose from "mongoose";
import Guest from "./guests.model.js";
import Booking from "../bookings/bookings.model.js";
import ApiError from "../../utils/ApiError.js";
import { BOOKING_STATUS } from "../../constants/status.js";
import { getPagination, buildPaginationMeta } from "../../utils/pagination.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseBoolean = (value) => {
  if (value === undefined || value === "") return undefined;
  return value === true || value === "true";
};

/*
 * Phone numbers are the unique key of a guest, so "+91 98765-43210",
 * "09876543210" and "9876543210" must all become the same value.
 */
export const normalizePhone = (value = "") => {
  let digits = String(value).replace(/\D/g, "");

  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);

  return digits;
};

const TEXT_FIELDS = ["name", "email", "gender", "address", "city", "state", "country"];

const hasValue = (value) =>
  typeof value === "string" ? value.trim() !== "" : value !== undefined && value !== null;


const profileFields = (details = {}) => {
  const out = {};

  TEXT_FIELDS.forEach((key) => {
    if (hasValue(details[key])) {
      out[key] = typeof details[key] === "string" ? details[key].trim() : details[key];
    }
  });

  if (details.dateOfBirth) out.dateOfBirth = details.dateOfBirth;

  if (details.idProof?.number) {
    out.idProof = {
      type: details.idProof.type || "",
      number: String(details.idProof.number).trim(),
      imageUrl: details.idProof.imageUrl || "",
      verified: false,
    };
  }

  return out;
};

/*
 * A returning guest only gets blank fields filled in. Existing data is never
 * overwritten by a booking (for example, a masked Aadhaar number must not
 * replace a full ID that was saved before).
 */
const fillMissingFields = (guest, details = {}) => {
  const incoming = profileFields(details);
  let changed = false;

  ["email", "address", "city", "state"].forEach((key) => {
    if (incoming[key] && !guest[key]) {
      guest[key] = incoming[key];
      changed = true;
    }
  });

  if (incoming.dateOfBirth && !guest.dateOfBirth) {
    guest.dateOfBirth = incoming.dateOfBirth;
    changed = true;
  }

  if (incoming.idProof && !guest.idProof?.number) {
    guest.idProof = incoming.idProof;
    changed = true;
  }

  return changed;
};

const assertCanBook = (guest) => {
  if (!guest.isActive) {
    throw new ApiError(400, "This guest profile is inactive");
  }

  if (guest.isBlacklisted) {
    throw new ApiError(
      403,
      `This guest is blacklisted${guest.blacklistReason ? `: ${guest.blacklistReason}` : ""}`
    );
  }
};




export const findOrCreateGuest = async (
  details,
  { actorId = null, accountUserId = null } = {}
) => {
  const phone = normalizePhone(details?.phone);

  if (phone.length < 7) {
    throw new ApiError(400, "Enter a valid guest phone number");
  }

  let guest = await Guest.findOne({ phone });

  if (!guest) {
    try {
      guest = await Guest.create({
        ...profileFields(details),
        phone,
        user: accountUserId,
        createdBy: actorId,
      });
      return { guest, created: true };
    } catch (error) {
      
      if (error.code !== 11000) throw error;
      guest = await Guest.findOne({ phone });
      if (!guest) throw error;
    }
  }

  assertCanBook(guest);

  let changed = fillMissingFields(guest, details);

  if (accountUserId && !guest.user) {
    guest.user = accountUserId;
    changed = true;
  }

  if (changed) await guest.save();

  return { guest, created: false };
};

/*
 * Returns the guest a booking belongs to:
 *  - guestId given (staff picked an existing guest): use that guest
 *  - otherwise: find by phone or create
 */
export const resolveGuest = async ({
  guestId,
  details,
  actorId = null,
  accountUserId = null,
}) => {
  if (guestId) {
    if (!mongoose.isValidObjectId(guestId)) {
      throw new ApiError(400, "Invalid guest id");
    }

    const guest = await Guest.findById(guestId);
    if (!guest) throw new ApiError(404, "Guest not found");

    assertCanBook(guest);

    if (fillMissingFields(guest, details)) await guest.save();

    return guest;
  }

  const { guest } = await findOrCreateGuest(details, { actorId, accountUserId });
  return guest;
};


export const getGuestForAccount = (userId) =>
  Guest.findOne({ user: userId }).select("_id").lean();


export const lookupGuestByPhone = async (phone) => {
  const normalized = normalizePhone(phone);

  if (normalized.length < 7) return { guest: null, stays: 0 };

  const guest = await Guest.findOne({ phone: normalized }).lean();
  if (!guest) return { guest: null, stays: 0 };

  const stays = await Booking.countDocuments({
    guest: guest._id,
    status: BOOKING_STATUS.CHECKED_OUT,
  });

  return { guest, stays };
};


export const suggestGuests = async (search = "") => {
  const text = String(search).trim();
  if (text.length < 2) return [];

  const regex = { $regex: escapeRegex(text), $options: "i" };
  const or = [{ name: regex }, { email: regex }];

  const digits = normalizePhone(text);
  if (digits.length >= 3) or.push({ phone: { $regex: escapeRegex(digits) } });

  return Guest.find({ isActive: true, $or: or })
    .select("name phone email gender city isVip isBlacklisted")
    .sort({ name: 1 })
    .limit(8)
    .lean();
};

const bookingStats = async (guestIds) => {
  if (!guestIds.length) return new Map();

  const rows = await Booking.aggregate([
    { $match: { guest: { $in: guestIds } } },
    {
      $group: {
        _id: "$guest",
        totalBookings: { $sum: 1 },
        completedStays: {
          $sum: { $cond: [{ $eq: ["$status", BOOKING_STATUS.CHECKED_OUT] }, 1, 0] },
        },
        totalSpent: {
          $sum: {
            $cond: [{ $eq: ["$status", BOOKING_STATUS.CHECKED_OUT] }, "$totalAmount", 0],
          },
        },
        lastStay: { $max: "$checkIn" },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row]));
};

export const listGuests = async (query = {}) => {
  const filter = {};

  if (query.search) {
    const text = String(query.search).trim();
    const regex = { $regex: escapeRegex(text), $options: "i" };
    const or = [{ name: regex }, { email: regex }];

    const digits = normalizePhone(text);
    if (digits.length >= 3) or.push({ phone: { $regex: escapeRegex(digits) } });

    filter.$or = or;
  }

  const isVip = parseBoolean(query.isVip);
  if (isVip !== undefined) filter.isVip = isVip;

  const isBlacklisted = parseBoolean(query.isBlacklisted);
  if (isBlacklisted !== undefined) filter.isBlacklisted = isBlacklisted;

  const isActive = parseBoolean(query.isActive);
  if (isActive !== undefined) filter.isActive = isActive;

  const { page, limit, skip } = getPagination(query);

  const [guests, total] = await Promise.all([
    Guest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Guest.countDocuments(filter),
  ]);

  const stats = await bookingStats(guests.map((guest) => guest._id));

  const items = guests.map((guest) => {
    const row = stats.get(String(guest._id));

    return {
      ...guest,
      totalBookings: row?.totalBookings || 0,
      completedStays: row?.completedStays || 0,
      totalSpent: row?.totalSpent || 0,
      lastStay: row?.lastStay || null,
    };
  });

  return { guests: items, meta: buildPaginationMeta(total, page, limit) };
};

/* ------------------------------- One guest ------------------------------- */

export const getGuestProfile = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, "Invalid guest id");

  const guest = await Guest.findById(id).lean();
  if (!guest) throw new ApiError(404, "Guest not found");

  const [bookings, stats] = await Promise.all([
    Booking.find({ guest: guest._id })
      .select(
        "bookingNumber checkIn checkOut nights status totalAmount paidAmount refundedAmount paymentStatus room roomType"
      )
      .populate("room", "roomNumber")
      .populate("roomType", "name")
      .sort({ checkIn: -1 })
      .limit(20)
      .lean(),
    bookingStats([guest._id]),
  ]);

  const row = stats.get(String(guest._id));

  return {
    guest,
    stats: {
      totalBookings: row?.totalBookings || 0,
      completedStays: row?.completedStays || 0,
      totalSpent: row?.totalSpent || 0,
      lastStay: row?.lastStay || null,
    },
    bookings,
  };
};

const EDITABLE_FIELDS = [
  "name",
  "email",
  "gender",
  "dateOfBirth",
  "address",
  "city",
  "state",
  "country",
  "notes",
];

export const updateGuest = async (id, data = {}) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, "Invalid guest id");

  const guest = await Guest.findById(id);
  if (!guest) throw new ApiError(404, "Guest not found");

  EDITABLE_FIELDS.forEach((key) => {
    if (data[key] !== undefined) guest[key] = data[key];
  });

  if (data.phone !== undefined) {
    const phone = normalizePhone(data.phone);

    if (phone.length < 7) throw new ApiError(400, "Enter a valid phone number");

    if (phone !== guest.phone) {
      const exists = await Guest.findOne({ phone, _id: { $ne: id } }).select("_id").lean();
      if (exists) throw new ApiError(409, "Another guest already uses this phone number");
      guest.phone = phone;
    }
  }

  if (data.idProof) {
    guest.idProof = {
      type: data.idProof.type || "",
      number: String(data.idProof.number || "").trim(),
      imageUrl: data.idProof.imageUrl ?? guest.idProof?.imageUrl ?? "",
      verified: Boolean(data.idProof.verified),
    };
  }

  await guest.save();
  return guest;
};

export const setGuestFlags = async (id, data = {}) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, "Invalid guest id");

  const guest = await Guest.findById(id);
  if (!guest) throw new ApiError(404, "Guest not found");

  if (data.isVip !== undefined) guest.isVip = Boolean(data.isVip);

  if (data.isBlacklisted !== undefined) {
    const blacklist = Boolean(data.isBlacklisted);
    const reason = String(data.blacklistReason || "").trim();

    if (blacklist && !reason) {
      throw new ApiError(400, "Enter a reason for blacklisting this guest");
    }

    guest.isBlacklisted = blacklist;
    guest.blacklistReason = blacklist ? reason : "";
  }

  await guest.save();
  return guest;
};

export const createGuest = async (data, actorId) => {
  const phone = normalizePhone(data.phone);
  if (phone.length < 7) throw new ApiError(400, "Enter a valid phone number");

  const exists = await Guest.findOne({ phone }).select("_id").lean();
  if (exists) throw new ApiError(409, "A guest with this phone number already exists");

  return Guest.create({ ...profileFields(data), phone, createdBy: actorId });
};


export const setGuestActive = async (id, isActive) => {
  const guest = await Guest.findByIdAndUpdate(id, { isActive }, { new: true });
  if (!guest) throw new ApiError(404, "Guest not found");
  return guest;
};


export const deleteGuest = async (id) => {
  const guest = await Guest.findById(id);
  if (!guest) throw new ApiError(404, "Guest not found");

  const bookings = await Booking.countDocuments({ guest: guest._id });
  if (bookings > 0) {
    throw new ApiError(
      400,
      "This guest has bookings and cannot be deleted. Deactivate the profile instead."
    );
  }

  await guest.deleteOne();
};