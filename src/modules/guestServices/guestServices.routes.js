import { Router } from "express";
import mongoose from "mongoose";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";
import ApiError from "../../utils/ApiError.js";

import {
  createRequest,
  deleteRequest,
  getRequestSummary,
  listRequests,
  updateRequest,
  updateRequestStatus,
} from "./guestServices.controller.js";

const router = Router();

const FRONT_DESK = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];
const MANAGEMENT = [ROLES.SUPER_ADMIN, ROLES.MANAGER];

const validateId = (req, res, next) =>
  mongoose.isValidObjectId(req.params.id)
    ? next()
    : next(new ApiError(400, "Invalid request id"));

router.use(protect);

// "/summary" must stay above "/:id".
router.get("/summary", authorize(...FRONT_DESK), getRequestSummary);

router.get("/", authorize(...FRONT_DESK), listRequests);
router.post("/", authorize(...FRONT_DESK), createRequest);

router.patch("/:id", authorize(...FRONT_DESK), validateId, updateRequest);
router.patch("/:id/status", authorize(...FRONT_DESK), validateId, updateRequestStatus);
router.delete("/:id", authorize(...MANAGEMENT), validateId, deleteRequest);

export default router;