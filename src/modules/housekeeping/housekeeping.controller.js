import * as service from "./housekeeping.service.js";
import asyncHandler from "../../utils/asyncHandler.js";
import User from "../users/users.model.js";
import { ROLES } from "../../constants/roles.js";

const handle = (callback) => async (req, res, next) => {
  try {
    await callback(req, res, next);
  } catch (error) {
    next(error);
  }
};

const userIdFrom = (req) => {
  const id = req.user?._id || req.user?.id;

  if (!id) {
    const error = new Error("Authentication required");
    error.statusCode = 401;
    throw error;
  }

  return id;
};

// Create a housekeeping task.
export const createTask = handle(async (req, res) => {
  const task = await service.createTask(
    req.body,
    userIdFrom(req)
  );

  res.status(201).json({
    success: true,
    message: "Housekeeping task created successfully",
    data: task,
  });
});

// Fetch tasks with filters and pagination.
export const listTasks = handle(async (req, res) => {
  const actorId = userIdFrom(req);

  const result = await service.listTasks(req.query, actorId);

  res.status(200).json({
    success: true,
    message: "Housekeeping tasks fetched successfully",
    data: result.tasks,
    pagination: result.pagination,
  });
});

// Fetch a single task.
export const getTaskById = handle(async (req, res) => {
  const task = await service.getTaskById(
    req.params.id,
    userIdFrom(req)
  );

  res.status(200).json({
    success: true,
    message: "Housekeeping task fetched successfully",
    data: task,
  });
});

// Assign a task to a staff member.
export const assignTask = handle(async (req, res) => {
  const task = await service.assignTask(
    req.params.id,
    req.body.assignedTo,
    userIdFrom(req)
  );

  res.status(200).json({
    success: true,
    message: "Staff assigned successfully",
    data: task,
  });
});

// Update task status, including cancellation.
export const updateTaskStatus = handle(async (req, res) => {
  const actorId = userIdFrom(req);

  const task = await service.updateTaskStatus(
    req.params.id,
    req.body.status,
    actorId,
    {
      notes: req.body.notes,
      maintenanceDetails: req.body.maintenanceDetails,
      cancellationReason: req.body.cancellationReason,
    }
  );

  res.status(200).json({
    success: true,
    message:
      req.body.status === "cancelled"
        ? "Housekeeping task cancelled successfully"
        : "Task status updated successfully",
    data: task,
  });
});

// Inspect a completed task.
export const inspectTask = handle(async (req, res) => {
  const task = await service.inspectTask(
    req.params.id,
    userIdFrom(req),
    req.body.inspectionNotes
  );

  res.status(200).json({
    success: true,
    message: "Housekeeping inspection completed",
    data: task,
  });
});

// Update completion state of a checklist item.
export const updateChecklistItem = handle(async (req, res) => {
  const task = await service.updateChecklistItem(
    req.params.id,
    req.params.itemId,
    req.body.isCompleted,
    userIdFrom(req)
  );

  res.status(200).json({
    success: true,
    message: "Checklist updated successfully",
    data: task,
  });
});

// Fetch housekeeping summary.
export const getSummary = handle(async (req, res) => {
  const summary = await service.getSummary(
    req.query,
    userIdFrom(req)
  );

  res.status(200).json({
    success: true,
    message: "Housekeeping summary fetched successfully",
    data: summary,
  });
});

export const getAssignableStaff = asyncHandler(async (req, res) => {
  const staff = await User.find({ role: ROLES.STAFF, isActive: true })
    .select("name email role profileImage")
    .sort({ name: 1 })
    .lean();

  res.status(200).json({
    success: true,
    message: "Assignable staff fetched successfully",
    data: staff,
  });
});


// Fetch staff that can be assigned to tasks.
export const listStaff = handle(async (req, res) => {
  const staff = await service.listAssignableStaff(userIdFrom(req));

  res.status(200).json({
    success: true,
    message: "Staff fetched successfully",
    data: staff,
  });
});