import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import * as p from "./payments.controller.js";

const router = Router();

const front = ["super_admin", "manager", "staff"];
const managers = ["super_admin", "manager"];

router.use(protect);

router.get("/", authorize(...front), p.listPayments);
router.get("/summary", authorize(...front), p.collectionSummary);
router.post("/:paymentId/void", authorize(...managers), p.voidPayment);

export default router;