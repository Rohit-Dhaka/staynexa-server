
import mongoose from "mongoose";
import Expense from "./expenses.model.js";

const isValidObjectId = (id) =>
  mongoose.Types.ObjectId.isValid(id);

export async function createExpense(data, userId) {
  if (!isValidObjectId(userId)) {
    const error = new Error("Invalid user ID");
    error.statusCode = 400;
    throw error;
  }

  return Expense.create({
    ...data,
    createdBy: userId,
  });
}

export async function getExpenses(userId, filters = {}) {
  if (!isValidObjectId(userId)) {
    const error = new Error("Invalid user ID");
    error.statusCode = 400;
    throw error;
  }

  const query = { createdBy: userId };

  if (filters.category) {
    query.category = filters.category;
  }

  if (filters.status) {
    query.status = filters.status;
  }

  if (filters.startDate || filters.endDate) {
    query.date = {};

    if (filters.startDate) {
      query.date.$gte = new Date(filters.startDate);
    }

    if (filters.endDate) {
      const endDate = new Date(filters.endDate);
      endDate.setHours(23, 59, 59, 999);
      query.date.$lte = endDate;
    }
  }

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 10));
  const skip = (page - 1) * limit;

  const [expenses, total] = await Promise.all([
    Expense.find(query)
      .sort({ date: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(query),
  ]);

  return {
    expenses,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getExpenseById(expenseId, userId) {
  if (!isValidObjectId(expenseId) || !isValidObjectId(userId)) {
    const error = new Error("Invalid expense or user ID");
    error.statusCode = 400;
    throw error;
  }

  const expense = await Expense.findOne({
    _id: expenseId,
    createdBy: userId,
  }).lean();

  if (!expense) {
    const error = new Error("Expense not found");
    error.statusCode = 404;
    throw error;
  }

  return expense;
}

export async function updateExpense(expenseId, userId, data) {
  if (!isValidObjectId(expenseId) || !isValidObjectId(userId)) {
    const error = new Error("Invalid expense or user ID");
    error.statusCode = 400;
    throw error;
  }

  const expense = await Expense.findOneAndUpdate(
    {
      _id: expenseId,
      createdBy: userId,
    },
    {
      ...data,
      updatedBy: userId,
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!expense) {
    const error = new Error("Expense not found");
    error.statusCode = 404;
    throw error;
  }

  return expense;
}

export async function deleteExpense(expenseId, userId) {
  if (!isValidObjectId(expenseId) || !isValidObjectId(userId)) {
    const error = new Error("Invalid expense or user ID");
    error.statusCode = 400;
    throw error;
  }

  const expense = await Expense.findOneAndDelete({
    _id: expenseId,
    createdBy: userId,
  });

  if (!expense) {
    const error = new Error("Expense not found");
    error.statusCode = 404;
    throw error;
  }

  return {
    message: "Expense deleted successfully",
  };
}
