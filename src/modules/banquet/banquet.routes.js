import { Router } from "express";

import * as controller from "./banquet.controller.js";

import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";

const router = Router();

const managers = [ROLES.SUPER_ADMIN, ROLES.MANAGER];
const internal = [...managers, ROLES.STAFF];
const guests = [ROLES.GUEST];

router.use(protect);
router.get("/summary", authorize(...internal), controller.summary);
router.get("/calendar", authorize(...internal), controller.calendar);

// router.get("/availability", authorize(...internal), controller.availability);
// router.post("/bookings", authorize(...internal), controller.createBooking);
// router.get("/halls", authorize(...internal), controller.listHalls);





router.get(
  "/availability",
  authorize(...internal, ...guests),
  controller.availability
);

router.get(
  "/halls",
  authorize(...internal, ...guests),
  controller.listHalls
);

router.post(
  "/bookings",
  authorize(...internal, ...guests),
  controller.createBooking
);

router.post("/halls", authorize(...managers), controller.createHall);
router.put("/halls/:id", authorize(...managers), controller.updateHall);
router.delete("/halls/:id", authorize(...managers), controller.deleteHall);

router.get("/catering", authorize(...internal), controller.listCatering);
router.post("/catering", authorize(...managers), controller.createCatering);
router.put("/catering/:id", authorize(...managers), controller.updateCatering);
router.delete("/catering/:id", authorize(...managers), controller.deleteCatering);

// router.get("/bookings", authorize(...internal), controller.listBookings);
// router.get("/bookings/:id", authorize(...internal), controller.getBooking);

router.get(
  "/bookings",
  authorize(...internal, ...guests),
  controller.listBookings
);

router.get(
  "/bookings/:id",
  authorize(...internal, ...guests),
  controller.getBooking
);

router.put("/bookings/:id", authorize(...internal), controller.updateBooking);
router.post("/bookings/:id/confirm", authorize(...managers), controller.confirmBooking);
router.post("/bookings/:id/cancel", authorize(...managers), controller.cancelBooking);
router.post("/bookings/:id/complete", authorize(...managers), controller.completeBooking);
router.post("/bookings/:id/payments", authorize(...internal), controller.addPayment);
router.post("/bookings/:id/payments/:paymentId/void", authorize(...managers), controller.voidPayment);

export default router;