import mongoose from "mongoose";
import { BILL_STATUS, CHARGE_CATEGORY } from "../../constants/status.js";

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const lineItemSchema = new mongoose.Schema(
  {
    category: { type: String, enum: Object.values(CHARGE_CATEGORY), default: CHARGE_CATEGORY.OTHER },
    description: { type: String, required: true, trim: true, maxlength: 200 },
    quantity: { type: Number, default: 1, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
    taxPercent: { type: Number, default: 0, min: 0, max: 100 },
    taxAmount: { type: Number, default: 0, min: 0 },
    chargedOn: { type: Date, default: Date.now },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    isVoided: { type: Boolean, default: false },
    voidReason: { type: String, trim: true, default: "" },
  },
  { _id: true }
);

const billSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, unique: true, sparse: true, trim: true },

    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    billTo: {
      name: { type: String, trim: true, default: "" },
      phone: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, default: "" },
      address: { type: String, trim: true, default: "" },
      companyName: { type: String, trim: true, default: "" },
      gstin: { type: String, trim: true, uppercase: true, default: "", maxlength: 15 },
    },

    lineItems: { type: [lineItemSchema], default: [] },

    subtotal: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, trim: true, default: "" },
    taxTotal: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },

    paidAmount: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },

    status: { type: String, enum: Object.values(BILL_STATUS), default: BILL_STATUS.DRAFT },

    notes: { type: String, trim: true, default: "", maxlength: 500 },
    finalizedAt: { type: Date, default: null },
    finalizedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    paidAt: { type: Date, default: null },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, trim: true, default: "" },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

billSchema.virtual("balanceAmount").get(function () {
  return Math.max(round2(this.grandTotal - this.paidAmount + this.refundedAmount), 0);
});

billSchema.methods.recalculate = function () {
  const active = this.lineItems.filter((i) => !i.isVoided);

  let subtotal = 0;
  active.forEach((item) => {
    item.amount = round2(item.quantity * item.unitPrice);
    subtotal += item.amount;
  });
  subtotal = round2(subtotal);

  const discount = Math.min(this.discountAmount || 0, subtotal);
  const ratio = subtotal > 0 ? discount / subtotal : 0;

  let taxTotal = 0;
  active.forEach((item) => {
    const taxable = item.amount - item.amount * ratio;
    item.taxAmount = round2((taxable * item.taxPercent) / 100);
    taxTotal += item.taxAmount;
  });
  taxTotal = round2(taxTotal);

  const exact = subtotal - discount + taxTotal;
  const rounded = Math.round(exact);

  this.subtotal = subtotal;
  this.discountAmount = round2(discount);
  this.taxTotal = taxTotal;
  this.roundOff = round2(rounded - exact);
  this.grandTotal = rounded;

  return this;
};

billSchema.pre("validate", function () {
  const locked = [BILL_STATUS.FINALIZED, BILL_STATUS.PAID, BILL_STATUS.VOID].includes(this.status);
  if (!this.isNew && locked && (this.isModified("lineItems") || this.isModified("discountAmount"))) {
    this.invalidate("lineItems", "Finalized bill mein changes allowed nahi hain");
    return;
  }
  if (!locked) this.recalculate();
});

billSchema.index({ status: 1, createdAt: -1 });
billSchema.index({ guest: 1 });

const Bill = mongoose.model("Bill", billSchema);

export default Bill;