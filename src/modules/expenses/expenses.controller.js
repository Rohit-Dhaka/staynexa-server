
import {
  createExpense,
  getExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
} from "./expenses.service.js";

const getUserId = (req) =>
  req.user?._id || req.user?.id;

const handleError = (res, error) => {
  const statusCode = error.statusCode || 500;

  return res.status(statusCode).json({
    success: false,
    message:
      statusCode === 500
        ? "Internal server error"
        : error.message,
  });
};

export async function createExpenseController(req, res) {
  try {
    const expense = await createExpense(req.body, getUserId(req));

    return res.status(201).json({
      success: true,
      message: "Expense created successfully",
      data: expense,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getExpensesController(req, res) {
  try {
    const result = await getExpenses(getUserId(req), req.query);

    return res.status(200).json({
      success: true,
      data: result.expenses,
      pagination: result.pagination,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getExpenseByIdController(req, res) {
  try {
    const expense = await getExpenseById(
      req.params.id,
      getUserId(req)
    );

    return res.status(200).json({
      success: true,
      data: expense,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateExpenseController(req, res) {
  try {
    const expense = await updateExpense(
      req.params.id,
      getUserId(req),
      req.body
    );

    return res.status(200).json({
      success: true,
      message: "Expense updated successfully",
      data: expense,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function deleteExpenseController(req, res) {
  try {
    const result = await deleteExpense(
      req.params.id,
      getUserId(req)
    );

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    return handleError(res, error);
  }
}
