import { Router } from "express";

import * as controller from "./payroll.controller.js";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";

const router = Router();

const admins = [ROLES.SUPER_ADMIN, ROLES.MANAGER];
const internal = [...admins, ROLES.STAFF];

router.use(protect);

router.get("/structures", authorize(...admins), controller.listStructures);
router.get("/structures/user/:userId", authorize(...admins), controller.structureHistory);
router.post("/structures", authorize(...admins), controller.createStructure);
router.put("/structures/:id", authorize(...admins), controller.updateStructure);
router.delete("/structures/:id", authorize(...admins), controller.deleteStructure);

router.get("/settings", authorize(...admins), controller.getSettings);
router.put("/settings", authorize(ROLES.SUPER_ADMIN), controller.updateSettings);

router.get("/advances", authorize(...internal), controller.listAdvances);
router.post("/advances", authorize(...admins), controller.createAdvance);
router.put("/advances/:id", authorize(...admins), controller.updateAdvance);
router.post("/advances/:id/cancel", authorize(...admins), controller.cancelAdvance);
router.post("/advances/:id/repay", authorize(...admins), controller.repayAdvance);

router.get("/summary", authorize(...admins), controller.summary);
router.post("/generate", authorize(...admins), controller.generate);
router.post("/approve-period", authorize(...admins), controller.approvePeriod);
router.post("/pay-period", authorize(...admins), controller.payPeriod);

router.get("/", authorize(...internal), controller.listPayslips);
router.get("/:id", authorize(...internal), controller.getPayslip);
router.post("/:id/lines", authorize(...admins), controller.addLine);
router.delete("/:id/lines/:lineId", authorize(...admins), controller.removeLine);
router.post("/:id/approve", authorize(...admins), controller.approvePayslip);
router.post("/:id/pay", authorize(...admins), controller.payPayslip);
router.post("/:id/cancel", authorize(...admins), controller.cancelPayslip);
router.post("/:id/reopen", authorize(...admins), controller.reopenPayslip);

export default router;