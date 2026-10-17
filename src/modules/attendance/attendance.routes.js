import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";
import * as a from "./attendance.controller.js";
import * as l from "./leave.controller.js";

const router = Router();

const internal = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];
const managers = [ROLES.SUPER_ADMIN, ROLES.MANAGER];

router.use(protect);

router.get("/me/today", authorize(...internal), a.myToday);
router.post("/clock-in", authorize(...internal), a.clockIn);
router.post("/clock-out", authorize(...internal), a.clockOut);

router.get("/daily", authorize(...managers), a.dailySheet);
router.get("/monthly", authorize(...internal), a.monthlySheet);
router.post("/mark", authorize(...managers), a.mark);
router.post("/bulk", authorize(...managers), a.bulk);

router.get("/settings", authorize(...internal), a.getSettings);
router.put("/settings", authorize(...managers), a.updateSettings);

router.get("/holidays", authorize(...internal), a.listHolidays);
router.post("/holidays", authorize(...managers), a.createHoliday);
router.put("/holidays/:id", authorize(...managers), a.updateHoliday);
router.delete("/holidays/:id", authorize(...managers), a.deleteHoliday);

router.post("/lock", authorize(...managers), a.lockMonth);
router.post("/unlock", authorize(ROLES.SUPER_ADMIN), a.unlockMonth);

router.get("/leaves", authorize(...internal), l.list);
router.post("/leaves", authorize(...internal), l.apply);
router.get("/leaves/:id", authorize(...internal), l.getOne);
router.post("/leaves/:id/review", authorize(...managers), l.review);
router.post("/leaves/:id/cancel", authorize(...internal), l.cancel);

router.get("/leave-balance", authorize(...internal), l.myBalance);
router.get("/leave-balances", authorize(...managers), l.allBalances);
router.put("/leave-balance", authorize(...managers), l.adjustBalance);

router.get("/", authorize(...internal), a.list);

export default router;