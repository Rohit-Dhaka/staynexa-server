import * as billing from "./billing.service.js";
import { handle } from "../../utils/handle.js";

export const getBill = handle(async (req) => ({
  data: await billing.getBillByBooking(req.params.id, req.user),
}));

export const addCharge = handle(
  async (req) => ({
    data: await billing.addCharge(req.params.id, req.body, req.user),
    message: "Charge add ho gaya",
  }),
  201
);

export const voidCharge = handle(async (req) => ({
  data: await billing.voidCharge(req.params.id, req.params.itemId, req.body.reason, req.user),
  message: "Charge void ho gaya",
}));

export const setDiscount = handle(async (req) => ({
  data: await billing.setDiscount(req.params.id, req.body, req.user),
  message: "Discount update ho gaya",
}));

export const updateBillTo = handle(async (req) => ({
  data: await billing.updateBillTo(req.params.id, req.body, req.user),
  message: "Bill details update ho gayi",
}));

export const getInvoice = handle(async (req) => ({
  data: await billing.getInvoice(req.params.id, req.user),
}));

export const listBills = handle(async (req) => ({
  data: await billing.listBills(req.query),
}));

export const revenueSummary = handle(async (req) => ({
  data: await billing.getRevenueSummary(req.query),
}));