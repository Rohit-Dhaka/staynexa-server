import { Router } from "express";

import * as controller from "./housekeeping.controller.js";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";

const router = Router();

const MANAGEMENT_ROLES = ["super_admin", "manager"];

const HOUSEKEEPING_ROLES = [...MANAGEMENT_ROLES, "staff"];

router.use(protect);
router.use(authorize(...HOUSEKEEPING_ROLES));

router.get("/summary", controller.getSummary);

router.get("/staff", authorize(...MANAGEMENT_ROLES), controller.getAssignableStaff);

router.post("/", authorize(...MANAGEMENT_ROLES), controller.createTask);

router.get("/", controller.listTasks);

router.get("/:id", controller.getTaskById);

router.patch("/:id/assign", authorize(...MANAGEMENT_ROLES), controller.assignTask);

router.patch("/:id/status", controller.updateTaskStatus);

router.patch("/:id/inspect", authorize(...MANAGEMENT_ROLES), controller.inspectTask);

router.patch("/:id/checklist/:itemId", controller.updateChecklistItem);
router.get( "/staff",authorize(...MANAGEMENT_ROLES),controller.listStaff);

export default router;