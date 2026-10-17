import { Router } from "express";

import * as controller from "./guests.controller.js";
import {
  validateFlags,
  validateObjectId,
  validateUpdateGuest,
} from "./guests.validator.js";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";

const router = Router();

const MANAGEMENT_ROLES = ["super_admin", "manager"];
const INTERNAL_ROLES = [...MANAGEMENT_ROLES, "staff"];

// Everyone on the team can look guests up. Guest accounts cannot.
router.use(protect);
router.use(authorize(...INTERNAL_ROLES));

// Keep the fixed routes above "/:id".
router.get("/lookup", controller.lookupGuest);
router.get("/suggest", controller.suggestGuests);

router.get("/", controller.listGuests);
router.get("/:id", validateObjectId, controller.getGuest);

// Only managers and super admins can edit a guest or change VIP / blacklist.
router.patch(
  "/:id",
  authorize(...MANAGEMENT_ROLES),
  validateObjectId,
  validateUpdateGuest,
  controller.updateGuest
);

router.patch(
  "/:id/flags",
  authorize(...MANAGEMENT_ROLES),
  validateObjectId,
  validateFlags,
  controller.updateGuestFlags
);

export default router;