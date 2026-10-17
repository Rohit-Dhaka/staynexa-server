
import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";

import {
  createExpenseController,
  getExpensesController,
  getExpenseByIdController,
  updateExpenseController,
  deleteExpenseController,
} from "./expenses.controller.js";

import {
  validateCreateExpense,
  validateUpdateExpense,
} from "./expenses.validator.js";

const router = Router();

// All expense routes require authentication
router.use(protect);

// GET /api/expenses
router.get("/", getExpensesController);

// GET /api/expenses/:id
router.get("/:id", getExpenseByIdController);

// POST /api/expenses
router.post("/", validateCreateExpense, createExpenseController);

// PATCH /api/expenses/:id
router.patch(
  "/:id",
  validateUpdateExpense,
  updateExpenseController
);

// DELETE /api/expenses/:id
router.delete("/:id", deleteExpenseController);

export default router;
