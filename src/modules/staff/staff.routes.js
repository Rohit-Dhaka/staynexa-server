import { Router } from "express";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";

import {
  createStaff,
  deleteStaff,
  getStaffById,
  getStaffSummary,
  listStaff,
  resetStaffPassword,
  updateStaff,
  updateStaffStatus,
} from "./staff.controller.js";

import {
  validateCreateStaff,
  validateObjectId,
  validateResetPassword,
  validateStatus,
  validateUpdateStaff,
} from "./staff.validator.js";

const router = Router();

// Every staff route is for the admin only.
router.use(protect, authorize(ROLES.SUPER_ADMIN));

// "/summary" must stay above "/:id".
router.get("/summary", getStaffSummary);

router.get("/", listStaff);
router.post("/", validateCreateStaff, createStaff);

router.get("/:id", validateObjectId, getStaffById);
router.patch("/:id", validateObjectId, validateUpdateStaff, updateStaff);
router.patch("/:id/status", validateObjectId, validateStatus, updateStaffStatus);
router.patch(
  "/:id/password",
  validateObjectId,
  validateResetPassword,
  resetStaffPassword
);
router.delete("/:id", validateObjectId, deleteStaff);

export default router;