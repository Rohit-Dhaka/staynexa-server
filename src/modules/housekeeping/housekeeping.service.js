import mongoose from "mongoose";

import Housekeeping from "./housekeeping.model.js";
import Room from "../rooms/rooms.model.js";
import User from "../users/users.model.js";

const MANAGEMENT_ROLES = ["super_admin", "manager"];
const ALLOWED_ROLES = [...MANAGEMENT_ROLES, "staff"];

const TASK_TYPES = [
  "room_cleaning",
  "bathroom_cleaning",
  "linen_change",
  "deep_cleaning",
  "maintenance",
  "restocking",
  "laundry",
  "public_area_cleaning",
  "other",
];

const PRIORITIES = ["low", "normal", "high", "urgent"];

const STATUSES = [
  "pending",
  "assigned",
  "in_progress",
  "completed",
  "inspected",
  "cancelled",
];

const fail = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

const validateId = (value, label) => {
  if (
    !value ||
    !mongoose.isObjectIdOrHexString(value)
  ) {
    fail(400, `Invalid ${label}`);
  }
};

const textValue = (
  value,
  label,
  maxLength,
  { required = false } = {}
) => {
  if (value === undefined) {
    if (required) fail(400, `${label} is required`);
    return "";
  }

  if (typeof value !== "string") {
    fail(400, `${label} must be a string`);
  }

  const trimmed = value.trim();

  if (required && !trimmed) {
    fail(400, `${label} is required`);
  }

  if (trimmed.length > maxLength) {
    fail(400, `${label} cannot exceed ${maxLength} characters`);
  }

  return trimmed;
};

const dateValue = (value, label) => {
  if (
    typeof value !== "string" &&
    !(value instanceof Date)
  ) {
    fail(400, `${label} must be a valid date`);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    fail(400, `${label} must be a valid date`);
  }

  return date;
};

const getActor = async (actorId) => {
  validateId(actorId, "user ID");

  const actor = await User.findById(actorId)
    .select("_id role")
    .lean();

  if (!actor) {
    fail(401, "Authenticated user no longer exists");
  }

  if (!ALLOWED_ROLES.includes(actor.role)) {
    fail(403, "You cannot access housekeeping");
  }

  return actor;
};

const isManagement = (actor) =>
  MANAGEMENT_ROLES.includes(actor.role);

const requireManagement = (actor) => {
  if (!isManagement(actor)) {
    fail(403, "Only managers and super admins can perform this action");
  }
};

const requireTaskAccess = (task, actor) => {
  if (isManagement(actor)) return;

  if (
    !task.assignedTo ||
    String(task.assignedTo) !== String(actor._id)
  ) {
    fail(403, "You can only access tasks assigned to you");
  }
};

const getExistingTask = async (taskId) => {
  validateId(taskId, "task ID");

  const task = await Housekeeping.findById(taskId);

  if (!task) {
    fail(404, "Housekeeping task not found");
  }

  return task;
};

const populateTask = (query) =>
  query
    .populate("room")
    .populate("assignedTo", "name email")
    .populate("createdBy", "name email")
    .populate("inspectedBy", "name email")
    .populate("cancelledBy", "name email");

const saveTask = async (task) => {
  try {
    await task.save();
    return task;
  } catch (error) {
    if (error.name === "VersionError") {
      fail(409, "Task changed. Refresh and try again.");
    }

    throw error;
  }
};

const buildFilter = (query, actor) => {
  const filter = {};

  if (query.status !== undefined) {
    if (!STATUSES.includes(query.status)) {
      fail(400, "Invalid task status");
    }

    filter.status = query.status;
  }

  if (query.priority !== undefined) {
    if (!PRIORITIES.includes(query.priority)) {
      fail(400, "Invalid priority");
    }

    filter.priority = query.priority;
  }

  if (query.taskType !== undefined) {
    if (!TASK_TYPES.includes(query.taskType)) {
      fail(400, "Invalid task type");
    }

    filter.taskType = query.taskType;
  }

  if (query.room !== undefined) {
    validateId(query.room, "room ID");
    filter.room = query.room;
  }

  if (query.assignedTo !== undefined) {
    validateId(query.assignedTo, "staff ID");

    if (
      !isManagement(actor) &&
      String(query.assignedTo) !== String(actor._id)
    ) {
      fail(403, "You can only view your assigned tasks");
    }

    filter.assignedTo = query.assignedTo;
  }

  if (!isManagement(actor)) {
    filter.assignedTo = actor._id;
  }

  if (
    query.from !== undefined ||
    query.to !== undefined
  ) {
    filter.scheduledAt = {};

    if (query.from !== undefined) {
      filter.scheduledAt.$gte = dateValue(query.from, "from");
    }

    if (query.to !== undefined) {
      filter.scheduledAt.$lte = dateValue(query.to, "to");
    }

    if (
      filter.scheduledAt.$gte &&
      filter.scheduledAt.$lte &&
      filter.scheduledAt.$gte > filter.scheduledAt.$lte
    ) {
      fail(400, "from must be before or equal to to");
    }
  }

  return filter;
};

const paginationNumber = (value, fallback, label) => {
  if (value === undefined) return fallback;

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number < 1) {
    fail(400, `${label} must be a positive integer`);
  }

  return number;
};

// Create a task.
export const createTask = async (body, actorId) => {
  const actor = await getActor(actorId);
  requireManagement(actor);

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    fail(400, "Invalid task data");
  }

  if (!TASK_TYPES.includes(body.taskType)) {
    fail(400, "Invalid task type");
  }

  const priority = body.priority ?? "normal";

  if (!PRIORITIES.includes(priority)) {
    fail(400, "Invalid priority");
  }

  const area = textValue(body.area, "Area", 150, {
    required: body.taskType === "public_area_cleaning",
  });

  let roomId = null;

  if (body.room !== undefined && body.room !== null) {
    validateId(body.room, "room ID");

    const room = await Room.findById(body.room)
      .select("_id")
      .lean();

    if (!room) fail(404, "Room not found");

    roomId = room._id;
  } else if (body.taskType !== "public_area_cleaning") {
    fail(400, "Room is required for this task type");
  }

  const checklistInput = body.checklist ?? [];

  if (!Array.isArray(checklistInput)) {
    fail(400, "Checklist must be an array");
  }

  if (checklistInput.length > 100) {
    fail(400, "Checklist cannot exceed 100 items");
  }

  const checklist = checklistInput.map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      fail(400, "Each checklist item must be an object");
    }

    return {
      title: textValue(item.title, "Checklist title", 200, {
        required: true,
      }),
      isCompleted: false,
    };
  });

  let assignedTo = null;

  if (body.assignedTo !== undefined && body.assignedTo !== null) {
    validateId(body.assignedTo, "staff ID");

    const staff = await User.findById(body.assignedTo)
      .select("_id role")
      .lean();

    if (!staff) fail(404, "Staff user not found");

    if (staff.role !== "staff") {
      fail(400, "Task must be assigned to a staff user");
    }

    assignedTo = staff._id;
  }

  // Use the document ID for a unique task reference.
  // This does not depend on an unknown counter-model structure.
  const taskId = new mongoose.Types.ObjectId();

  const task = new Housekeeping({
    _id: taskId,
    taskNumber: `HK-${taskId.toHexString().toUpperCase()}`,
    room: roomId,
    assignedTo,
    status: assignedTo ? "assigned" : "pending",
    taskType: body.taskType,
    area,
    priority,
    scheduledAt:
      body.scheduledAt === undefined
        ? new Date()
        : dateValue(body.scheduledAt, "Scheduled date"),
    checklist,
    notes: textValue(body.notes, "Notes", 2000),
    maintenanceDetails: textValue(
      body.maintenanceDetails,
      "Maintenance details",
      2000
    ),
    createdBy: actor._id,
  });

  await saveTask(task);

  return populateTask(Housekeeping.findById(task._id));
};

// List tasks with filters and pagination.
export const listTasks = async (query = {}, actorId) => {
  const actor = await getActor(actorId);
  const filter = buildFilter(query, actor);

  const page = paginationNumber(query.page, 1, "Page");
  const limit = Math.min(
    paginationNumber(query.limit, 20, "Limit"),
    100
  );

  const [tasks, total] = await Promise.all([
    populateTask(Housekeeping.find(filter))
      .sort({ scheduledAt: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    Housekeeping.countDocuments(filter),
  ]);

  return {
    tasks,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

// Get one task.
export const getTaskById = async (taskId, actorId) => {
  const actor = await getActor(actorId);
  const task = await getExistingTask(taskId);

  requireTaskAccess(task, actor);

  return populateTask(Housekeeping.findById(task._id));
};

// Assign or reassign a task before work starts.
export const assignTask = async (
  taskId,
  staffId,
  actorId
) => {
  const actor = await getActor(actorId);
  requireManagement(actor);
  validateId(staffId, "staff ID");

  const [task, staff] = await Promise.all([
    getExistingTask(taskId),
    User.findById(staffId).select("_id role").lean(),
  ]);

  if (!staff) fail(404, "Staff user not found");

  if (staff.role !== "staff") {
    fail(400, "Task must be assigned to a staff user");
  }

  if (!["pending", "assigned"].includes(task.status)) {
    fail(400, "Only pending or assigned tasks can be reassigned");
  }

  task.assignedTo = staff._id;
  task.status = "assigned";

  return saveTask(task);
};

// Start, complete, or cancel a task.
export const updateTaskStatus = async (
  taskId,
  status,
  actorId,
  details = {}
) => {
  if (!STATUSES.includes(status)) {
    fail(400, "Invalid task status");
  }

  const actor = await getActor(actorId);
  const task = await getExistingTask(taskId);

  requireTaskAccess(task, actor);

  if (status === "assigned") {
    fail(400, "Use the assign endpoint to assign a task");
  }

  if (status === "inspected") {
    fail(400, "Use the inspection endpoint to inspect a task");
  }

  if (status === "cancelled") {
    requireManagement(actor);
  }

  const transitions = {
    pending: ["cancelled"],
    assigned: ["in_progress", "cancelled"],
    in_progress: ["completed", "cancelled"],
    completed: [],
    inspected: [],
    cancelled: [],
  };

  if (!transitions[task.status]?.includes(status)) {
    fail(
      400,
      `Cannot change status from ${task.status} to ${status}`
    );
  }

  if (details.notes !== undefined) {
    task.notes = textValue(details.notes, "Notes", 2000);
  }

  if (details.maintenanceDetails !== undefined) {
    task.maintenanceDetails = textValue(
      details.maintenanceDetails,
      "Maintenance details",
      2000
    );
  }

  if (status === "in_progress") {
    if (!task.assignedTo) {
      fail(400, "Assign a staff member before starting the task");
    }

    task.startedAt = new Date();
  }

  if (status === "completed") {
    if (task.checklist.some((item) => !item.isCompleted)) {
      fail(400, "Complete all checklist items before finishing");
    }

    task.completedAt = new Date();
  }

  if (status === "cancelled") {
    task.cancellationReason = textValue(
      details.cancellationReason,
      "Cancellation reason",
      500,
      { required: true }
    );
    task.cancelledAt = new Date();
    task.cancelledBy = actor._id;
  }

  task.status = status;

  return saveTask(task);
};

// Inspect a completed task.
export const inspectTask = async (
  taskId,
  inspectorId,
  inspectionNotes
) => {
  const actor = await getActor(inspectorId);
  requireManagement(actor);

  const task = await getExistingTask(taskId);

  if (task.status !== "completed") {
    fail(400, "Only completed tasks can be inspected");
  }

  task.inspectionNotes = textValue(
    inspectionNotes,
    "Inspection notes",
    2000
  );
  task.status = "inspected";
  task.inspectedAt = new Date();
  task.inspectedBy = actor._id;

  return saveTask(task);
};

// Update one checklist item.
export const updateChecklistItem = async (
  taskId,
  itemId,
  isCompleted,
  actorId
) => {
  validateId(itemId, "checklist item ID");

  if (typeof isCompleted !== "boolean") {
    fail(400, "isCompleted must be true or false");
  }

  const actor = await getActor(actorId);
  const task = await getExistingTask(taskId);

  requireTaskAccess(task, actor);

  if (!["assigned", "in_progress"].includes(task.status)) {
    fail(
      400,
      "Checklist can only be updated for assigned or active tasks"
    );
  }

  const item = task.checklist.id(itemId);

  if (!item) {
    fail(404, "Checklist item not found");
  }

  item.isCompleted = isCompleted;

  return saveTask(task);
};

// Summary respects the same access scope and filters as listing.
export const getSummary = async (query = {}, actorId) => {
  const actor = await getActor(actorId);
  const filter = buildFilter(query, actor);

  // Aggregation filters need actual ObjectId values.
  const match = { ...filter };

  for (const field of ["room", "assignedTo"]) {
    if (match[field]) {
      match[field] = new mongoose.Types.ObjectId(
        String(match[field])
      );
    }
  }

  const [statusCounts, priorityCounts, total] = await Promise.all([
    Housekeeping.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]),

    Housekeeping.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$priority",
          count: { $sum: 1 },
        },
      },
    ]),

    Housekeeping.countDocuments(filter),
  ]);

  const byStatus = Object.fromEntries(
    STATUSES.map((status) => [status, 0])
  );

  const byPriority = Object.fromEntries(
    PRIORITIES.map((priority) => [priority, 0])
  );

  for (const { _id, count } of statusCounts) {
    byStatus[_id] = count;
  }

  for (const { _id, count } of priorityCounts) {
    byPriority[_id] = count;
  }

  return {
    total,
    byStatus,
    byPriority,
  };
};

// Active staff users that tasks can be assigned to.
export const listAssignableStaff = async (actorId) => {
  const actor = await getActor(actorId);
  requireManagement(actor);

  return User.find({ role: "staff", isActive: { $ne: false } })
    .select("_id name email department designation")
    .sort({ name: 1 })
    .lean();
};