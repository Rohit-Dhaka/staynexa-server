import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import * as bill from "./billing.controller.js";

const router = Router();

router.use(protect);

router.get("/", authorize("super_admin", "manager", "staff"), bill.listBills);
router.get("/revenue", authorize("super_admin", "manager"), bill.revenueSummary);

export default router;