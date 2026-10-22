import { Router } from "express";
import mongoose from "mongoose";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";
import ApiError from "../../utils/ApiError.js";

import {
  createReview,
  deleteReview,
  getReviewSummary,
  listReviews,
  replyToReview,
  updateReviewStatus,
  getEligibleBookings,
  getMyReviews,
  createGuestReview,
} from "./reviews.controller.js";

const router = Router();

const FRONT_DESK = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];
const MANAGEMENT = [ROLES.SUPER_ADMIN, ROLES.MANAGER];

const validateId = (req, res, next) =>
  mongoose.isValidObjectId(req.params.id)
    ? next()
    : next(new ApiError(400, "Invalid review id"));

router.use(protect);


// Guest review routes
router.get(
  "/guest/eligible-bookings",
  authorize(ROLES.GUEST),
  getEligibleBookings
);

router.get(
  "/guest/my",
  authorize(ROLES.GUEST),
  getMyReviews
);

router.post(
  "/guest",
  authorize(ROLES.GUEST),
  createGuestReview
);

// "/summary" must stay above "/:id".
router.get("/summary", authorize(...FRONT_DESK), getReviewSummary);

router.get("/", authorize(...FRONT_DESK), listReviews);
router.post("/", authorize(...FRONT_DESK), createReview);

router.patch("/:id/reply", authorize(...MANAGEMENT), validateId, replyToReview);
router.patch("/:id/status", authorize(...MANAGEMENT), validateId, updateReviewStatus);
router.delete("/:id", authorize(...MANAGEMENT), validateId, deleteReview);

export default router;