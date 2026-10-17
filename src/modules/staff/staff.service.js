import User from "../users/users.model.js";
// import { createNotification } from "../notifications/notifications.service.js";
import {createNotification,notifyRoles,} from "../notifications/notifications.service.js";

import ApiError from "../../utils/ApiError.js";
import { ROLES } from "../../constants/roles.js";
import { hashPassword } from "../../utils/hashPassword.js";
import {
  getPagination,
  buildPaginationMeta,
} from "../../utils/pagination.js";


export const STAFF_ROLES = [ROLES.MANAGER, ROLES.STAFF];

const SAFE_FIELDS = "-password -__v";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseBoolean = (value) => {
  if (value === undefined || value === "") return undefined;
  return value === true || value === "true";
};

const assertStaffRole = (role) => {
  if (!STAFF_ROLES.includes(role)) {
    throw new ApiError(400, "Role must be Manager or Staff");
  }
};

const findStaffOrThrow = async (id) => {
  const staff = await User.findOne({
    _id: id,
    role: { $in: STAFF_ROLES },
  });

  if (!staff) {
    throw new ApiError(404, "Staff member not found");
  }

  return staff;
};

const toSafe = (staff) => {
  const object = staff.toObject();
  delete object.password;
  delete object.__v;
  return object;
};

/*
 * Only explicitly supported staff fields are accepted.
 * Empty date values are converted to null.
 */
const buildStaffPayload = (data = {}) => {
  const payload = {};

  const stringFields = [
    "name",
    "phone",
    "department",
    "designation",
    "gender",
  ];

  for (const field of stringFields) {
    if (data[field] !== undefined) {
      payload[field] =
        typeof data[field] === "string"
          ? data[field].trim()
          : data[field];
    }
  }

  if (data.email !== undefined) {
    payload.email = String(data.email).trim().toLowerCase();
  }

  if (data.role !== undefined) {
    assertStaffRole(data.role);
    payload.role = data.role;
  }

  for (const field of ["dateOfBirth", "joiningDate"]) {
    if (data[field] !== undefined) {
      payload[field] = data[field] || null;
    }
  }

  if (data.address !== undefined) {
    const address = data.address || {};

    payload.address = {
      line1: String(address.line1 ?? "").trim(),
      city: String(address.city ?? "").trim(),
      state: String(address.state ?? "").trim(),
      pincode: String(address.pincode ?? "").trim(),
    };
  }

  if (data.emergencyContact !== undefined) {
    const contact = data.emergencyContact || {};

    payload.emergencyContact = {
      name: String(contact.name ?? "").trim(),
      phone: String(contact.phone ?? "").trim(),
      relation: String(contact.relation ?? "").trim(),
    };
  }

  if (data.idProof !== undefined) {
    if (data.idProof === null) {
      payload.idProof = null;
    } else {
      payload.idProof = {
        type: String(data.idProof?.type ?? "").trim(),
        number: String(data.idProof?.number ?? "").trim(),
      };
    }
  }

  return payload;
};


const sendStaffWelcomeNotification = async (staff) => {
  try {
    await createNotification({
      recipient: staff._id,
      title: "Welcome to StayNexa",
      message: "Your staff account has been created successfully.",
      category: "staff",
      link: "/staff/dashboard",
      metadata: {
        staffId: String(staff._id),
        role: staff.role,
      },
    });
  } catch (error) {
    console.error("Staff welcome notification failed:", error);
  }
};


/* -------------------------------- Create -------------------------------- */

export const createStaff = async (data, adminId) => {
  if (!data?.name?.trim()) {
    throw new ApiError(400, "Name is required");
  }

  if (!data?.email?.trim()) {
    throw new ApiError(400, "Email is required");
  }

  if (!data?.password) {
    throw new ApiError(400, "Password is required");
  }

  assertStaffRole(data.role);

  const payload = buildStaffPayload(data);

  const exists = await User.findOne({ email: payload.email });

  if (exists) {
    throw new ApiError(409, "A user with this email already exists");
  }

  payload.password = await hashPassword(data.password);
  payload.isActive = true;
  payload.createdBy = adminId;

  // This property requires a matching field in users.model.js.
  payload.mustChangePassword = true;

  // const staff = await User.create(payload);
  // await sendStaffWelcomeNotification(staff);
  // return toSafe(staff);
  const staff = await User.create(payload);

// Welcome notification for the newly created staff member
await sendStaffWelcomeNotification(staff);

// Alert Super Admin and Managers
try {
  const result = await notifyRoles({
    roles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
    title: "New Staff Added",
    message: `${staff.name} has been added as ${staff.role}.`,
    category: "staff",
    link: "/staff",
    metadata: {
      staffId: String(staff._id),
      role: staff.role,
    },
  });

  console.log("Staff admin notifications created:", result.created);
} catch (error) {
  console.error("Staff admin notification failed:", error);
}

return toSafe(staff);
};

/* --------------------------------- List --------------------------------- */

export const listStaff = async (query = {}) => {
  const filter = {
    role: { $in: STAFF_ROLES },
  };

  if (query.search?.trim()) {
    const regex = {
      $regex: escapeRegex(query.search.trim()),
      $options: "i",
    };

    filter.$or = [
      { name: regex },
      { email: regex },
      { phone: regex },
      { department: regex },
      { designation: regex },
    ];
  }

  if (query.role) {
    assertStaffRole(query.role);
    filter.role = query.role;
  }

  if (query.department) {
    filter.department = query.department;
  }

  const isActive = parseBoolean(query.isActive);

  if (isActive !== undefined) {
    filter.isActive = isActive;
  }

  const { page, limit, skip } = getPagination(query);

  const [staff, total] = await Promise.all([
    User.find(filter)
      .select(SAFE_FIELDS)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    User.countDocuments(filter),
  ]);

  return {
    staff,
    meta: buildPaginationMeta(total, page, limit),
  };
};

/* ------------------------------ Summary --------------------------------- */

export const getStaffSummary = async () => {
  const rows = await User.aggregate([
    { $match: { role: { $in: STAFF_ROLES } } },
    { $group: { _id: "$isActive", count: { $sum: 1 } } },
  ]);

  const summary = { total: 0, active: 0, inactive: 0 };

  for (const row of rows) {
    summary.total += row.count;

    if (row._id) {
      summary.active = row.count;
    } else {
      summary.inactive = row.count;
    }
  }

  return summary;
};

/* ------------------------------- Read one ------------------------------- */

export const getStaffById = async (id) => {
  const staff = await User.findOne({
    _id: id,
    role: { $in: STAFF_ROLES },
  }).select(SAFE_FIELDS);

  if (!staff) {
    throw new ApiError(404, "Staff member not found");
  }

  return staff;
};

/* -------------------------------- Update -------------------------------- */

export const updateStaff = async (id, data = {}) => {
  const staff = await findStaffOrThrow(id);

  // Password, status and ownership have dedicated operations.
  const {
    password: _password,
    isActive: _isActive,
    mustChangePassword: _mustChange,
    createdBy: _createdBy,
    lastLoginAt: _lastLoginAt,
    ...allowedData
  } = data;

  const payload = buildStaffPayload(allowedData);

  if (payload.email && payload.email !== staff.email) {
    const exists = await User.findOne({
      email: payload.email,
      _id: { $ne: id },
    });

    if (exists) {
      throw new ApiError(409, "A user with this email already exists");
    }
  }

  // Assign nested objects as complete objects so old values can be cleared.
  for (const [key, value] of Object.entries(payload)) {
    staff.set(key, value);
  }

  await staff.save();

  return toSafe(staff);
};

/* ----------------------- Activate / deactivate -------------------------- */

export const setStaffActive = async (id, isActive) => {
  const staff = await findStaffOrThrow(id);

  staff.isActive = Boolean(isActive);

  await staff.save();

  return toSafe(staff);
};

/* --------------------------- Reset password ----------------------------- */

export const resetStaffPassword = async (id, newPassword) => {
  if (!newPassword) {
    throw new ApiError(400, "New password is required");
  }

  const staff = await findStaffOrThrow(id);

  staff.password = await hashPassword(newPassword);

  // Requires mustChangePassword to be declared in users.model.js.
  staff.set("mustChangePassword", true);

  await staff.save();

  return toSafe(staff);
};

/* -------------------------------- Delete -------------------------------- */

export const deleteStaff = async (id, currentUserId) => {
  if (String(id) === String(currentUserId)) {
    throw new ApiError(400, "You cannot delete your own account");
  }

  // Only Manager/Staff are found here, so Super Admin is protected.
  const staff = await findStaffOrThrow(id);

  await staff.deleteOne();

  return { _id: id };
};