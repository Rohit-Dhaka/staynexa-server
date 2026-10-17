import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import * as c from "./calendar.controller.js";

const router = Router();

router.use(protect, authorize("super_admin", "manager", "staff"));

router.get("/month", c.month);
router.get("/timeline", c.timeline);
router.get("/day", c.day);
router.get("/availability", c.availability);

export default router;