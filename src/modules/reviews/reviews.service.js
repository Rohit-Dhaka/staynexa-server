import Review from "./reviews.model.js";
import mongoose from "mongoose";
import Booking from "../bookings/bookings.model.js";
import Guest from "../guests/guests.model.js";
import ApiError from "../../utils/ApiError.js";
import { BOOKING_STATUS } from "../../constants/status.js";
import { getPagination, buildPaginationMeta } from "../../utils/pagination.js";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const CATEGORY_KEYS = ["cleanliness", "service", "comfort", "food", "valueForMoney"];

const POPULATE = [
  { path: "room", select: "roomNumber" },
  { path: "booking", select: "bookingNumber checkIn checkOut" },
];

const toRating = (value, label) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    throw new ApiError(400, `${label} must be between 1 and 5`);
  }
  return n;
};

const findOrThrow = async (id) => {
  const review = await Review.findById(id);
  if (!review) throw new ApiError(404, "Review not found");
  return review;
};

export const createReview = async (data = {}, userId) => {
  const bookingNumber = String(data.bookingNumber || "").trim();
  if (!bookingNumber) throw new ApiError(400, "Booking number is required");

  const booking = await Booking.findOne({ bookingNumber });
  if (!booking) throw new ApiError(404, "Booking not found");

  if (booking.status !== BOOKING_STATUS.CHECKED_OUT) {
    throw new ApiError(400, "A review can be added only after the guest has checked out");
  }

  if (await Review.exists({ booking: booking._id })) {
    throw new ApiError(409, "A review already exists for this booking");
  }

  const categories = {};
  CATEGORY_KEYS.forEach((key) => {
    const value = data.categories?.[key];
    if (value !== undefined && value !== null && value !== "") {
      categories[key] = toRating(value, key);
    }
  });

  const guest = await Guest.findOne({ phone: booking.guestDetails?.phone }).select("_id");

  const review = await Review.create({
    booking: booking._id,
    guest: guest?._id || null,
    room: booking.room,
    guestName: booking.guestDetails?.name || "",
    rating: toRating(data.rating, "Rating"),
    categories,
    comment: String(data.comment || "").trim(),
    createdBy: userId,
  });

  return Review.findById(review._id).populate(POPULATE).lean();
};

export const listReviews = async (query = {}) => {
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.rating) filter.rating = Number(query.rating);

  if (query.search?.trim()) {
    const regex = { $regex: escapeRegex(query.search.trim()), $options: "i" };
    filter.$or = [{ guestName: regex }, { comment: regex }];
  }

  const { page, limit, skip } = getPagination(query);

  const [items, total] = await Promise.all([
    Review.find(filter)
      .populate(POPULATE)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
};

// Only published reviews count towards the average.
export const getReviewSummary = async () => {
  const [rows, total, hidden] = await Promise.all([
    Review.aggregate([
      { $match: { status: "published" } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
    Review.countDocuments({ status: "published" }),
    Review.countDocuments({ status: "hidden" }),
  ]);

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  rows.forEach((row) => {
    distribution[row._id] = row.count;
    sum += row._id * row.count;
  });

  return {
    total,
    hidden,
    average: total ? Math.round((sum / total) * 10) / 10 : 0,
    distribution,
  };
};

export const replyToReview = async (id, text, userId) => {
  const reply = String(text || "").trim();
  if (!reply) throw new ApiError(400, "Enter a reply");

  const review = await findOrThrow(id);
  review.reply = { text: reply, by: userId, at: new Date() };

  await review.save();
  return Review.findById(id).populate(POPULATE).lean();
};

export const setReviewStatus = async (id, status) => {
  if (!["published", "hidden"].includes(status)) {
    throw new ApiError(400, "Status must be published or hidden");
  }

  const review = await findOrThrow(id);
  review.status = status;

  await review.save();
  return Review.findById(id).populate(POPULATE).lean();
};

export const deleteReview = async (id) => {
  const review = await findOrThrow(id);
  await review.deleteOne();
  return { _id: id };
};



/**
 * Find the Guest record linked to the logged-in User.
 */
const findGuestForUser = async (userId) => {
  const guest = await Guest.findOne({
    user: userId,
    isActive: true,
  }).select("_id name user");

  if (!guest) {
    console.log("Logged-in user ID:", String(userId));
    console.log("Guest profile not linked to this user");
    throw new ApiError(404, "Guest profile not found for this account");
  }

  return guest;
};

/**
 * Return checked-out bookings belonging to this guest
 * that do not already have a review.
 */
export const getEligibleBookings = async (userId) => {
  const guest = await findGuestForUser(userId);

  const reviewedBookingIds = await Review.distinct("booking", {
    guest: guest._id,
  });

  const bookings = await Booking.find({
    guest: guest._id,
    status: BOOKING_STATUS.CHECKED_OUT,
    _id: { $nin: reviewedBookingIds },
  })
    .select("bookingNumber room checkIn checkOut status")
    .populate("room", "roomNumber")
    .sort({ checkedOutAt: -1, createdAt: -1 })
    .lean();

  return { bookings };
};

/**
 * Return only reviews submitted by this guest.
 */
export const getMyReviews = async (userId) => {
  const guest = await findGuestForUser(userId);

  const reviews = await Review.find({
    guest: guest._id,
  })
    .populate(POPULATE)
    .sort({ createdAt: -1 })
    .lean();

  return { reviews };
};

/**
 * Submit a review for a booking owned by the logged-in guest.
 * The client sends bookingId, not a trusted guest or user ID.
 */
export const createGuestReview = async (data = {}, userId) => {
  const guest = await findGuestForUser(userId);

  const bookingId = String(data.bookingId || "").trim();

  if (!mongoose.isValidObjectId(bookingId)) {
    throw new ApiError(400, "A valid booking ID is required");
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    guest: guest._id,
    status: BOOKING_STATUS.CHECKED_OUT,
  });

  if (!booking) {
    throw new ApiError(
      404,
      "Eligible checked-out booking not found for this guest"
    );
  }

  if (await Review.exists({ booking: booking._id })) {
    throw new ApiError(
      409,
      "A review already exists for this booking"
    );
  }

  const rating = toRating(data.rating, "Rating");

  const categories = {};

  CATEGORY_KEYS.forEach((key) => {
    const value = data.categories?.[key];

    if (value !== undefined && value !== null && value !== "") {
      categories[key] = toRating(value, key);
    }
  });

  const comment = String(data.comment || "").trim();

  if (comment.length > 1000) {
    throw new ApiError(
      400,
      "Comment must not exceed 1000 characters"
    );
  }

  try {
    const review = await Review.create({
      booking: booking._id,
      guest: guest._id,
      room: booking.room,
      guestName: guest.name,
      rating,
      categories,
      comment,
      status: "published",
      createdBy: userId,
    });

    return Review.findById(review._id)
      .populate(POPULATE)
      .lean();
  } catch (error) {
    // The unique booking index also prevents duplicate reviews
    // if two requests arrive at nearly the same time.
    if (error?.code === 11000) {
      throw new ApiError(
        409,
        "A review already exists for this booking"
      );
    }

    throw error;
  }
};
