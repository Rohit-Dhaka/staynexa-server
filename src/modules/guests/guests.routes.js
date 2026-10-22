import { Router } from "express";

import * as controller from "./guests.controller.js";
import {
  validateCreateGuest,
  validateFlags,
  validateObjectId,
  validateStatus,
  validateUpdateGuest,
} from "./guests.validator.js";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";

const router = Router();

const MANAGEMENT_ROLES = ["super_admin", "manager"];
const INTERNAL_ROLES = [...MANAGEMENT_ROLES, "staff"];


router.use(protect);
router.use(authorize(...INTERNAL_ROLES));


router.get("/lookup", controller.lookupGuest);
router.get("/suggest", controller.suggestGuests);

router.get("/", controller.listGuests);


router.post(
  "/",
  authorize(...MANAGEMENT_ROLES),
  validateCreateGuest,
  controller.createGuest
);

router.get("/:id", validateObjectId, controller.getGuest);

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

router.patch(
  "/:id/status",
  authorize(...MANAGEMENT_ROLES),
  validateObjectId,
  validateStatus,
  controller.updateGuestStatus
);


router.delete(
  "/:id",
  authorize("super_admin"),
  validateObjectId,
  controller.deleteGuest
);

export default router;