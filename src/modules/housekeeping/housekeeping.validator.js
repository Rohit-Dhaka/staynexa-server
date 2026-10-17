
import mongoose from "mongoose";

export const TASK_TYPES = [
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


export const PRIORITIES = ["low", "normal", "high", "urgent"];

export const STATUSES = [
  "pending",
  "assigned",
  "in_progress",
  "completed",
  "inspected",
  "cancelled",
];

const fail = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

const isPlainObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  !(value instanceof Date);

export const validateObjectId = (value, field = "ID") => {
  if (
    value === undefined ||
    value === null ||
    !mongoose.isObjectIdOrHexString(value)
  ) {
    fail(`Invalid ${field}`);
  }
};

const validateText = (
  value,
  field,
  maxLength,
  { required = false } = {},
) => {
  if (value === undefined || value === null) {
    if (required) fail(`${field} is required`);
    return;
  }

  if (typeof value !== "string") {
    fail(`${field} must be a string`);
  }

  const trimmed = value.trim();

  if (required && !trimmed) {
    fail(`${field} is required`);
  }

  if (trimmed.length > maxLength) {
    fail(`${field} cannot exceed ${maxLength} characters`);
  }
};

const validateDate = (value, field = "Scheduled date") => {
  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    !(value instanceof Date)
  ) {
    fail(`${field} must be a valid date`);
  }

  if (
    typeof value === "string" &&
    value.trim() === ""
  ) {
    fail(`${field} must be a valid date`);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    fail(`${field} must be a valid date`);
  }
};

// Validate task creation payload against the Housekeeping model.
export const validateCreateTask = (body = {}) => {
  if (!isPlainObject(body)) {
    fail("Invalid task data");
  }

  if (!TASK_TYPES.includes(body.taskType)) {
    fail("Invalid task type");
  }

  if (
    body.priority !== undefined &&
    !PRIORITIES.includes(body.priority)
  ) {
    fail("Invalid priority");
  }

  const isPublicArea =
    body.taskType === "public_area_cleaning";

  // Room is optional only for public-area cleaning.
  if (
    body.room === undefined ||
    body.room === null ||
    body.room === ""
  ) {
    if (!isPublicArea) {
      fail("Room is required for this task type");
    }
  } else {
    validateObjectId(body.room, "room ID");
  }

  // Public-area cleaning requires an area name.
  validateText(body.area, "Area", 150, {
    required: isPublicArea,
  });

  if (body.assignedTo !== undefined && body.assignedTo !== null) {
    if (body.assignedTo === "") {
      fail("Invalid staff ID");
    }

    validateObjectId(body.assignedTo, "staff ID");
  }

  if (body.scheduledAt !== undefined) {
    validateDate(body.scheduledAt);
  }

  validateText(body.notes, "Notes", 2000);

  validateText(
    body.maintenanceDetails,
    "Maintenance details",
    2000,
  );

  if (body.checklist !== undefined) {
    if (!Array.isArray(body.checklist)) {
      fail("Checklist must be an array");
    }

    // Model has no checklist maximum, but API limits input size.
    if (body.checklist.length > 100) {
      fail("Checklist cannot exceed 100 items");
    }

    body.checklist.forEach((item, index) => {
      if (!isPlainObject(item)) {
        fail(`Checklist item ${index + 1} must be an object`);
      }

      validateText(item.title, "Checklist title", 200, {
        required: true,
      });

      // New checklist items must start incomplete.
      if (
        item.isCompleted !== undefined &&
        typeof item.isCompleted !== "boolean"
      ) {
        fail(
          `Checklist item ${index + 1} isCompleted must be true or false`,
        );
      }

      // Clients must not supply their own MongoDB subdocument ID.
      if (item._id !== undefined) {
        fail("Checklist item IDs cannot be supplied when creating a task");
      }
    });
  }
};

// Validate task status updates.
export const validateTaskStatus = (status) => {
  if (typeof status !== "string" || !STATUSES.includes(status)) {
    fail("Invalid housekeeping status");
  }
};

// Validate staff assignment payload.
export const validateAssignTask = (body = {}) => {
  if (!isPlainObject(body)) {
    fail("Invalid assignment data");
  }

  validateObjectId(body.assignedTo, "staff ID");
};

// Validate checklist item updates.
export const validateChecklistUpdate = (body = {}) => {
  if (!isPlainObject(body)) {
    fail("Invalid checklist update");
  }

  if (typeof body.isCompleted !== "boolean") {
    fail("isCompleted must be true or false");
  }
};

// Validate inspection notes.
export const validateInspection = (body = {}) => {
  if (!isPlainObject(body)) {
    fail("Invalid inspection data");
  }

  validateText(body.inspectionNotes, "Inspection notes", 2000);
};

// Validate optional fields supplied when updating task status.
export const validateStatusDetails = (body = {}) => {
  if (!isPlainObject(body)) {
    fail("Invalid status update data");
  }

  validateText(body.notes, "Notes", 2000);

  validateText(
    body.maintenanceDetails,
    "Maintenance details",
    2000,
  );

  validateText(
    body.cancellationReason,
    "Cancellation reason",
    500,
    {
      required: body.status === "cancelled",
    },
  );
};

// Validate task-list query filters.
export const validateTaskFilters = (query = {}) => {
  if (!isPlainObject(query)) {
    fail("Invalid task filters");
  }

  if (
    query.status !== undefined &&
    !STATUSES.includes(query.status)
  ) {
    fail("Invalid task status");
  }

  if (
    query.priority !== undefined &&
    !PRIORITIES.includes(query.priority)
  ) {
    fail("Invalid priority");
  }

  if (
    query.taskType !== undefined &&
    !TASK_TYPES.includes(query.taskType)
  ) {
    fail("Invalid task type");
  }

  if (query.room !== undefined) {
    validateObjectId(query.room, "room ID");
  }

  if (query.assignedTo !== undefined) {
    validateObjectId(query.assignedTo, "staff ID");
  }

  if (query.from !== undefined) {
    validateDate(query.from, "from");
  }

  if (query.to !== undefined) {
    validateDate(query.to, "to");
  }

  if (query.from !== undefined && query.to !== undefined) {
    if (new Date(query.from) > new Date(query.to)) {
      fail("from must be before or equal to to");
    }
  }

  for (const field of ["page", "limit"]) {
    if (query[field] !== undefined) {
      const value = Number(query[field]);

      if (!Number.isSafeInteger(value) || value < 1) {
        fail(`${field} must be a positive integer`);
      }
    }
  }
};
