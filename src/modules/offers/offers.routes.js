
import { Router } from "express";
import * as controller from "./offers.controller.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";

const router = Router();

const MANAGEMENT_ROLES = ["super_admin", "manager"];
const COUPON_ROLES = ["super_admin", "manager", "guest"];

// Guest: active offers only
router.get(
  "/guest/available",
  protect,
  authorize("guest"),
  controller.listGuestOffers
);

// Guest and management: coupon preview
router.post(
  "/validate",
  protect,
  authorize(...COUPON_ROLES),
  controller.validateCoupon
);

// Management-only routes
router.get(
  "/",
  protect,
  authorize(...MANAGEMENT_ROLES),
  controller.listOffers
);

router.post(
  "/",
  protect,
  authorize(...MANAGEMENT_ROLES),
  controller.createOffer
);

router.get(
  "/:id",
  protect,
  authorize(...MANAGEMENT_ROLES),
  controller.getOffer
);

router.patch(
  "/:id/status",
  protect,
  authorize(...MANAGEMENT_ROLES),
  controller.setOfferStatus
);

router.patch(
  "/:id",
  protect,
  authorize(...MANAGEMENT_ROLES),
  controller.updateOffer
);

router.delete(
  "/:id",
  protect,
  authorize(...MANAGEMENT_ROLES),
  controller.deleteOffer
);

export default router;
