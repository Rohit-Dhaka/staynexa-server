import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import userRoutes from "../modules/users/users.routes.js";
import roomsRoutes from "../modules/rooms/rooms.routes.js";
import bookingsRoutes from "../modules/bookings/bookings.routes.js";
import frontdeskRoutes from "../modules/frontdesk/frontdesk.routes.js";
import staffRoutes from "../modules/staff/staff.routes.js";
import bookingRoutes from "../modules/bookings/bookings.routes.js";
import calendarRoutes from "../modules/bookings/calendar.routes.js";
import paymentRoutes from "../modules/payments/payments.routes.js";
import billingRoutes from "../modules/billing/billing.routes.js";
import attendanceRoutes from "../modules/attendance/attendance.routes.js";
import housekeepingRoutes from "../modules/housekeeping/housekeeping.routes.js";
import banquetRoutes from "../modules/banquet/banquet.routes.js";

import payrollRoutes from "../modules/payroll/payroll.routes.js";

import expenseRoutes from "../modules/expenses/expenses.routes.js"
import guestRoutes from "../modules/guests/guests.routes.js ";
import guestRequestRoutes from "../modules/guestServices/guestServices.routes.js";
import reviewRoutes from "../modules/reviews/reviews.routes.js";
import offerRoutes from "../modules/offers/offers.routes.js";
import notificationsRoute from '../modules/notifications/notifications.routes.js'



const router = Router();

router.get("/health", (req, res) => {
  res.status(200).json({ success: true, message: "StayNexa API is running" });
});

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/rooms", roomsRoutes);
router.use("/bookings", bookingsRoutes);
router.use("/front-desk", frontdeskRoutes);
router.use("/staff", staffRoutes);
router.use("/bookings", bookingRoutes);
router.use("/calendar", calendarRoutes);
router.use("/payments", paymentRoutes);
router.use("/billing", billingRoutes);
router.use("/attendance", attendanceRoutes);
router.use("/housekeeping", housekeepingRoutes);
router.use("/banquet", banquetRoutes);
router.use("/payroll", payrollRoutes);
router.use("/expenses", expenseRoutes);
router.use("/guests", guestRoutes);
router.use("/guest-requests", guestRequestRoutes);
router.use("/reviews", reviewRoutes);
router.use("/offers", offerRoutes);
router.use("/notifications", notificationsRoute);


export default router;