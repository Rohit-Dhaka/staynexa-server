
import * as staffService from "./staff.service.js";

// Standard API response: { success, statusCode, message, data }
const send = (res, statusCode, message, data) =>
  res.status(statusCode).json({
    success: true,
    statusCode,
    message,
    data,
  });

// Forward async errors to the error middleware.
const handle = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Allow only the staff fields accepted by the frontend.
const STAFF_FIELDS = [
  "name",
  "email",
  "password",
  "role",
  "phone",
  "department",
  "designation",
  "joiningDate",
  "gender",
  "dateOfBirth",
  "address",
  "emergencyContact",
  "idProof",
];

const pickStaffPayload = (body = {}, includePassword = false) => {
  const payload = {};

  for (const field of STAFF_FIELDS) {
    if (field === "password" && !includePassword) continue;

    if (Object.prototype.hasOwnProperty.call(body, field)) {
      payload[field] = body[field];
    }
  }

  return payload;
};

// Create staff member
export const createStaff = handle(async (req, res) => {
  const payload = pickStaffPayload(req.body, true);

    console.log("========== CREATE STAFF ==========");
  console.log("Request body:", JSON.stringify(req.body, null, 2));
  console.log("Filtered payload:", JSON.stringify(payload, null, 2));

  const staff = await staffService.createStaff(
    payload,
    req.user._id
  );

  return send(
    res,
    201,
    "Staff member created successfully",
    { staff }
  );
});

// List staff members
export const listStaff = handle(async (req, res) => {
  const data = await staffService.listStaff(req.query);

  return send(
    res,
    200,
    "Staff fetched successfully",
    data
  );
});

// Staff summary
export const getStaffSummary = handle(async (req, res) => {
  const summary = await staffService.getStaffSummary();

  return send(
    res,
    200,
    "Staff summary fetched successfully",
    { summary }
  );
});

// Get one staff member
export const getStaffById = handle(async (req, res) => {
  const staff = await staffService.getStaffById(req.params.id);

  return send(
    res,
    200,
    "Staff member fetched successfully",
    { staff }
  );
});

// Update staff profile
export const updateStaff = handle(async (req, res) => {
  const payload = pickStaffPayload(req.body);

  const staff = await staffService.updateStaff(
    req.params.id,
    payload
  );

  return send(
    res,
    200,
    "Staff member updated successfully",
    { staff }
  );
});

// Activate or deactivate staff
export const updateStaffStatus = handle(async (req, res) => {
  const staff = await staffService.setStaffActive(
    req.params.id,
    req.body.isActive
  );

  return send(
    res,
    200,
    staff.isActive
      ? "Staff member activated"
      : "Staff member deactivated",
    { staff }
  );
});

// Reset staff password
export const resetStaffPassword = handle(async (req, res) => {
  await staffService.resetStaffPassword(
    req.params.id,
    req.body.password
  );

  return send(
    res,
    200,
    "Password reset successfully",
    null
  );
});


// Delete staff member
export const deleteStaff = handle(async (req, res) => {
  await staffService.deleteStaff(
    req.params.id,
    req.user._id
  );

  return send(
    res,
    200,
    "Staff member deleted successfully",
    null
  );
});