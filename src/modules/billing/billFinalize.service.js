import Bill from "./billing.model.js";
import { BILL_STATUS } from "../../constants/status.js";
import { nextInvoiceNumber } from "../common/counter.model.js";

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export const finalizeBill = async (billId, user) => {
  const bill = await Bill.findById(billId);
  if (!bill) throw fail("Bill nahi mila", 404);
  if (bill.status !== BILL_STATUS.DRAFT) return bill;

  if (!bill.lineItems.some((item) => !item.isVoided)) {
    throw fail("Khali bill finalize nahi ho sakta");
  }

  await bill.save();

  if (!bill.invoiceNumber) bill.invoiceNumber = await nextInvoiceNumber();
  bill.status = BILL_STATUS.FINALIZED;
  bill.finalizedAt = new Date();
  bill.finalizedBy = user?._id || null;

  if (bill.balanceAmount <= 0) {
    bill.status = BILL_STATUS.PAID;
    bill.paidAt = new Date();
  }

  await bill.save();
  return bill;
};