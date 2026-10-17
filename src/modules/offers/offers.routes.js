
import { Router } from "express";
import * as controller from "./offers.controller.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";

const router = Router();

const MANAGEMENT_ROLES = ["super_admin", "manager"];

router.use(protect);
router.use(authorize(...MANAGEMENT_ROLES));

router.get("/", controller.listOffers);
router.post("/", controller.createOffer);
router.post("/validate", controller.validateCoupon);
router.get("/:id", controller.getOffer);
router.patch("/:id", controller.updateOffer);
router.patch("/:id/status", controller.setOfferStatus);
router.delete("/:id", controller.deleteOffer);

export default router;
