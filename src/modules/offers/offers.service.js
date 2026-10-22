
import mongoose from "mongoose";
import Offer from "./offers.model.js";
import ApiError  from "../../utils/ApiError.js";

const normalizeCode = (value) =>
  String(value || "").trim().toUpperCase();

const validObjectId = (id) => mongoose.isValidObjectId(id);

const calculateDiscount = (offer, subtotal) => {
  let discount =
    offer.discountType === "PERCENTAGE"
      ? (subtotal * offer.discountValue) / 100
      : offer.discountValue;

  if (offer.maxDiscount != null) {
    discount = Math.min(discount, offer.maxDiscount);
  }

  return Math.min(Math.round(discount * 100) / 100, subtotal);
};

const validateOfferInput = (data, partial = false) => {
  if (!partial || data.name !== undefined) {
    if (!String(data.name || "").trim()) {
      throw new ApiError(400, "Offer name is required");
    }
  }

  if (!partial || data.code !== undefined) {
    const code = normalizeCode(data.code);
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
      throw new ApiError(400, "Coupon code must be 3-40 letters, numbers, _ or -");
    }
  }

  if (!partial || data.discountType !== undefined) {
    if (!["PERCENTAGE", "FIXED"].includes(data.discountType)) {
      throw new ApiError(400, "Discount type must be PERCENTAGE or FIXED");
    }
  }

  if (!partial || data.discountValue !== undefined) {
    const value = Number(data.discountValue);
    if (!Number.isFinite(value) || value <= 0) {
      throw new ApiError(400, "Discount value must be greater than zero");
    }

    const type = data.discountType;
    if (type === "PERCENTAGE" && value > 100) {
      throw new ApiError(400, "Percentage discount cannot exceed 100");
    }
  }

  if (data.startsAt !== undefined && Number.isNaN(Date.parse(data.startsAt))) {
    throw new ApiError(400, "Invalid start date");
  }

  if (data.endsAt !== undefined && Number.isNaN(Date.parse(data.endsAt))) {
    throw new ApiError(400, "Invalid end date");
  }

  if (
    data.startsAt &&
    data.endsAt &&
    new Date(data.endsAt) <= new Date(data.startsAt)
  ) {
    throw new ApiError(400, "End date must be after start date");
  }

  for (const field of ["minBookingAmount", "maxDiscount"]) {
    if (data[field] != null && (!Number.isFinite(Number(data[field])) || Number(data[field]) < 0)) {
      throw new ApiError(400, `${field} must be zero or greater`);
    }
  }

  for (const field of ["minNights", "usageLimit", "perGuestLimit"]) {
    if (
      data[field] != null &&
      (!Number.isInteger(Number(data[field])) || Number(data[field]) < 1)
    ) {
      throw new ApiError(400, `${field} must be a positive whole number`);
    }
  }

  if (
    data.applicableRoomTypes !== undefined &&
    (!Array.isArray(data.applicableRoomTypes) ||
      data.applicableRoomTypes.some((id) => !validObjectId(id)))
  ) {
    throw new ApiError(400, "Invalid applicable room types");
  }
};

const allowedFields = [
  "name",
  "code",
  "description",
  "discountType",
  "discountValue",
  "maxDiscount",
  "minBookingAmount",
  "minNights",
  "applicableRoomTypes",
  "startsAt",
  "endsAt",
  "usageLimit",
  "perGuestLimit",
];

const pickFields = (data) => {
  const result = {};
  for (const field of allowedFields) {
    if (data[field] !== undefined) result[field] = data[field];
  }
  if (result.code) result.code = normalizeCode(result.code);
  return result;
};

export const listOffers = async (query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const filter = {};

  if (query.status && ["DRAFT", "ACTIVE", "PAUSED"].includes(query.status)) {
    filter.status = query.status;
  }

  if (query.search) {
    const search = String(query.search).trim();
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { code: { $regex: search, $options: "i" } },
    ];
  }

  const [items, total] = await Promise.all([
    Offer.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Offer.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
};

export const getOfferById = async (id) => {
  if (!validObjectId(id)) throw new ApiError(400, "Invalid offer id");

  const offer = await Offer.findById(id).lean();
  if (!offer) throw new ApiError(404, "Offer not found");

  return offer;
};

export const createOffer = async (data = {}, userId) => {
  const input = pickFields(data);
  validateOfferInput(input);

  try {
    return await Offer.create({
      ...input,
      status: "DRAFT",
      createdBy: userId || null,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "This coupon code already exists");
    }
    throw error;
  }
};

export const updateOffer = async (id, data = {}) => {
  if (!validObjectId(id)) throw new ApiError(400, "Invalid offer id");

  const offer = await Offer.findById(id);
  if (!offer) throw new ApiError(404, "Offer not found");

  const input = pickFields(data);
  validateOfferInput(input, true);

  const merged = {
    name: input.name ?? offer.name,
    code: input.code ?? offer.code,
    discountType: input.discountType ?? offer.discountType,
    discountValue: input.discountValue ?? offer.discountValue,
    startsAt: input.startsAt ?? offer.startsAt,
    endsAt: input.endsAt ?? offer.endsAt,
  };

  validateOfferInput(merged);

  Object.assign(offer, input);

  try {
    await offer.save();
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "This coupon code already exists");
    }
    throw error;
  }

  return offer;
};

export const setOfferStatus = async (id, status) => {
  if (!validObjectId(id)) throw new ApiError(400, "Invalid offer id");
  if (!["DRAFT", "ACTIVE", "PAUSED"].includes(status)) {
    throw new ApiError(400, "Invalid offer status");
  }

  const offer = await Offer.findById(id);
  if (!offer) throw new ApiError(404, "Offer not found");

  if (status === "ACTIVE") {
    if (offer.endsAt <= offer.startsAt) {
      throw new ApiError(400, "Offer dates are invalid");
    }
    if (offer.usageLimit != null && offer.usedCount >= offer.usageLimit) {
      throw new ApiError(400, "Offer usage limit has been reached");
    }
  }

  offer.status = status;
  await offer.save();
  return offer;
};

export const deleteOffer = async (id) => {
  if (!validObjectId(id)) throw new ApiError(400, "Invalid offer id");

  const offer = await Offer.findById(id);
  if (!offer) throw new ApiError(404, "Offer not found");

  if (offer.usedCount > 0) {
    throw new ApiError(409, "This offer has been used; pause it instead of deleting");
  }

  await offer.deleteOne();
  return { id };
};

export const validateCoupon = async (data = {}) => {
  const code = normalizeCode(data.code);
  if (!code) throw new ApiError(400, "Coupon code is required");

  const subtotal = Number(data.subtotal);
  const nights = Number(data.nights || 1);

  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    throw new ApiError(400, "A valid booking subtotal is required");
  }

  if (!Number.isInteger(nights) || nights < 1) {
    throw new ApiError(400, "Nights must be a positive whole number");
  }

  const offer = await Offer.findOne({ code }).lean();
  if (!offer) throw new ApiError(404, "Invalid coupon code");

  const now = new Date();

  if (offer.status !== "ACTIVE") throw new ApiError(400, "This offer is not active");
  if (now < offer.startsAt || now > offer.endsAt) {
    throw new ApiError(400, "This offer is outside its validity period");
  }
  if (offer.usageLimit != null && offer.usedCount >= offer.usageLimit) {
    throw new ApiError(400, "This offer has reached its usage limit");
  }
  if (subtotal < offer.minBookingAmount) {
    throw new ApiError(400, `Minimum booking amount is ₹${offer.minBookingAmount}`);
  }
  if (nights < offer.minNights) {
    throw new ApiError(400, `Minimum stay is ${offer.minNights} night(s)`);
  }

  if (
    offer.applicableRoomTypes.length > 0 &&
    (!data.roomTypeId ||
      !offer.applicableRoomTypes.some((id) => String(id) === String(data.roomTypeId)))
  ) {
    throw new ApiError(400, "This offer is not valid for the selected room type");
  }

  // Preview only. Booking creation must revalidate using server-calculated prices.
  const discount = calculateDiscount(offer, subtotal);

  return {
    offerId: offer._id,
    code: offer.code,
    discountType: offer.discountType,
    discount,
    subtotal,
    finalAmount: Math.max(0, Math.round((subtotal - discount) * 100) / 100),
  };
};


export const listGuestOffers = async () => {
  const now = new Date();

  return Offer.find({
    status: "ACTIVE",
    startsAt: { $lte: now },
    endsAt: { $gte: now },
    $or: [
      { usageLimit: null },
      { usageLimit: { $exists: false } },
      { $expr: { $lt: ["$usedCount", "$usageLimit"] } },
    ],
  })
    .select(
      "name code description discountType discountValue maxDiscount minBookingAmount minNights applicableRoomTypes startsAt endsAt"
    )
    .sort({ createdAt: -1 })
    .lean();
};
