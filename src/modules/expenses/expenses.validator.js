
import { z } from "zod";

const expenseCategories = [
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

const paymentMethods = [
  "Cash",
  "Card",
  "Bank Transfer",
  "UPI",
  "Other",
];

const expenseStatuses = [
  "Pending",
  "Paid",
  "Cancelled",
];

const expenseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Expense title is required")
    .max(150, "Title cannot exceed 150 characters"),

  category: z
    .enum(expenseCategories)
    .default("Other"),

  amount: z
    .coerce
    .number()
    .positive("Amount must be greater than zero"),

  date: z
    .coerce
    .date()
    .optional(),

  paymentMethod: z
    .enum(paymentMethods)
    .default("Cash"),

  vendor: z
    .string()
    .trim()
    .max(150, "Vendor cannot exceed 150 characters")
    .optional()
    .default(""),

  description: z
    .string()
    .trim()
    .max(1000, "Description cannot exceed 1000 characters")
    .optional()
    .default(""),

  receiptUrl: z
    .string()
    .trim()
    .optional()
    .default(""),

  status: z
    .enum(expenseStatuses)
    .default("Paid"),
});

const updateExpenseSchema = expenseSchema
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field is required to update an expense"
  );

export function validateCreateExpense(req, res, next) {
  const result = expenseSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  req.body = result.data;
  next();
}

export function validateUpdateExpense(req, res, next) {
  const result = updateExpenseSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  req.body = result.data;
  next();
}
