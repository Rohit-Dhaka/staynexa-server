import { Router } from "express";
import * as frontdeskController from "./frontdesk.controller.js";
import { checkOutSchema } from "./frontdesk.validator.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";

const router = Router();

const internal = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];

router.use(protect, authorize(...internal));

router.get("/overview", frontdeskController.getOverview);
router.post("/:id/check-in", frontdeskController.checkIn);
router.post("/:id/check-out", validate(checkOutSchema), frontdeskController.checkOut);

export default router;