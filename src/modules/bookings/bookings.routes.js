import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import * as b from "./bookings.controller.js";
import * as p from "../payments/payments.controller.js";
import * as bill from "../billing/billing.controller.js";

const router = Router();

const front = ["super_admin", "manager", "staff"];
const withGuest = [...front, "guest"];
const managers = ["super_admin", "manager"];

router.use(protect);

router.get("/availability", authorize(...withGuest), b.checkAvailability);

router.get("/", authorize(...withGuest), b.getBookings);
router.post("/", authorize(...withGuest), b.createBooking);
router.post("/hold", authorize(...front), b.createHold);

router.get("/:id", authorize(...withGuest), b.getBooking);
router.put("/:id", authorize(...front), b.updateBooking);

router.post("/:id/convert", authorize(...front), b.convertHold);
router.post("/:id/extend-hold", authorize(...front), b.extendHold);

router.post("/:id/check-in", authorize(...front), b.checkIn);
router.get("/:id/checkout-summary", authorize(...front), b.getCheckoutSummary);
router.post("/:id/check-out", authorize(...front), b.checkOut);
router.post("/:id/extend", authorize(...front), b.extend);
router.post("/:id/change-room", authorize(...front), b.changeRoom);

router.get("/:id/cancel-quote", authorize(...front), b.getCancelQuote);
router.post("/:id/cancel", authorize(...front), b.cancel);
router.post("/:id/no-show", authorize(...front), b.noShow);

router.get("/:id/payments", authorize(...front), p.getBookingPayments);
router.post("/:id/payments", authorize(...front), p.addPayment);
router.post("/:id/refund", authorize(...managers), p.refund);

router.get("/:id/bill", authorize(...withGuest), bill.getBill);
router.get("/:id/invoice", authorize(...withGuest), bill.getInvoice);
router.post("/:id/bill/charges", authorize(...front), bill.addCharge);
router.post("/:id/bill/charges/:itemId/void", authorize(...front), bill.voidCharge);
router.put("/:id/bill/discount", authorize(...managers), bill.setDiscount);
router.put("/:id/bill/bill-to", authorize(...front), bill.updateBillTo);

export default router;