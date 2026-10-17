import { Router } from "express";
import * as usersController from "./users.controller.js";
import {
  createStaffSchema,
  updateStaffSchema,
  resetPasswordSchema,
} from "./users.validator.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";

const router = Router();

router.use(protect, authorize(ROLES.SUPER_ADMIN));

router.post("/", validate(createStaffSchema), usersController.createStaff);
router.get("/", usersController.listStaff);
router.get("/:id", usersController.getStaff);
router.patch("/:id", validate(updateStaffSchema), usersController.updateStaff);
router.patch("/:id/activate", usersController.activateStaff);
router.patch("/:id/deactivate", usersController.deactivateStaff);
router.patch(
  "/:id/reset-password",
  validate(resetPasswordSchema),
  usersController.resetStaffPassword
);
router.delete("/:id", usersController.deleteStaff);

export default router;