import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import * as controller from "./notifications.controller.js";

const router = Router();
router.use(protect);
router.get("/", controller.listMine);
router.patch("/read-all", controller.markAllRead);
router.delete("/read", controller.clearRead);
router.patch("/:id/read", controller.markRead);
router.delete("/:id", controller.removeOne);
export default router;
