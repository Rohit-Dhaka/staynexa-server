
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


router.use(protect);


router.get("/", getExpensesController);


router.get("/:id", getExpenseByIdController);


router.post("/", validateCreateExpense, createExpenseController);


router.patch(
  "/:id",
  validateUpdateExpense,
  updateExpenseController
);


router.delete("/:id", deleteExpenseController);

export default router;
