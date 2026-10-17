import * as payments from "./payments.service.js";
import { handle } from "../../utils/handle.js";

export const getBookingPayments = handle(async (req) => ({
  data: await payments.getBookingPayments(req.params.id),
}));

export const addPayment = handle(
  async (req) => ({
    data: await payments.recordPayment(req.params.id, req.body, req.user),
    message: "Payment record ho gayi",
  }),
  201
);

export const refund = handle(async (req) => ({
  data: await payments.refundPayment(req.params.id, req.body, req.user),
  message: "Refund ho gaya",
}));

export const listPayments = handle(async (req) => ({
  data: await payments.listPayments(req.query),
}));

export const collectionSummary = handle(async (req) => ({
  data: await payments.getCollectionSummary(req.query),
}));

export const voidPayment = handle(async (req) => ({
  data: await payments.voidPayment(req.params.paymentId, req.body.reason, req.user),
  message: "Payment void ho gayi",
}));