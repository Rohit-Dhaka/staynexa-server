
import mongoose from "mongoose";

const EXPENSE_CATEGORIES = [
  "Utilities",
  "Maintenance",
  "Housekeeping",
  "Food & Beverage",
  "Salary",
  "Supplies",
  "Marketing",
  "Transportation",
  "Other",
];

const PAYMENT_METHODS = [
  "Cash",
  "Card",
  "Bank Transfer",
  "UPI",
  "Other",
];

const EXPENSE_STATUSES = [
  "Pending",
  "Paid",
  "Cancelled",
];

const expenseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Expense title is required"],
      trim: true,
      maxlength: 150,
    },

    category: {
      type: String,
      required: [true, "Expense category is required"],
      enum: EXPENSE_CATEGORIES,
      default: "Other",
    },

    amount: {
      type: Number,
      required: [true, "Expense amount is required"],
      min: [0.01, "Expense amount must be greater than zero"],
    },

    date: {
      type: Date,
      required: [true, "Expense date is required"],
      default: Date.now,
    },

    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: "Cash",
    },

    vendor: {
      type: String,
      trim: true,
      maxlength: 150,
      default: "",
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    receiptUrl: {
      type: String,
      trim: true,
      default: "",
    },

    status: {
      type: String,
      enum: EXPENSE_STATUSES,
      default: "Paid",
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

expenseSchema.index({ date: -1 });
expenseSchema.index({ category: 1, date: -1 });
expenseSchema.index({ status: 1, date: -1 });

const Expense = mongoose.model("Expense", expenseSchema);

export {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  EXPENSE_STATUSES,
};

export default Expense;
