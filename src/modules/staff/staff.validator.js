import mongoose from "mongoose";
import ApiError from "../../utils/ApiError.js";
import { STAFF_ROLES } from "./staff.service.js";

/*
 * Self-contained validation (no Joi / Zod needed).
 * Each validator checks req.body, then replaces it with a cleaned copy that
 * contains ONLY the allowed fields, so a client can never send isActive,
 * createdBy, mustChangePassword and so on.
 */

export const DEPARTMENTS = [
  "front_desk",
  "housekeeping",
  "food_beverage",
  "maintenance",
  "accounts",
  "security",
  "management",
  "other",
];

const GENDERS = ["male", "female", "other"];
const ID_TYPES = ["aadhaar", "pan", "driving_license", "voter_id", "passport"];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const clean = (value) =>
  typeof value === "string" ? value.trim() : value;

const isEmpty = (value) =>
  value === undefined || value === null || clean(value) === "";

const validatePasswordValue = (password, errors, label = "Password") => {
  if (typeof password !== "string" || password.length < 8) {
    errors.push(`${label} must be at least 8 characters`);
  } else if (password.length > 64) {
    errors.push(`${label} must be at most 64 characters`);
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.push(`${label} must contain at least one letter and one number`);
  }
};

const parseDate = (value, label, errors, { notFuture = false } = {}) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    errors.push(`${label} is not a valid date`);
    return undefined;
  }

  if (notFuture && date > new Date()) {
    errors.push(`${label} cannot be in the future`);
    return undefined;
  }

  return date;
};

const pickString = (source, key, { max = 100, label } = {}, errors) => {
  const value = clean(source?.[key]);
  if (isEmpty(value)) return undefined;

  if (typeof value !== "string") {
    errors.push(`${label || key} must be text`);
    return undefined;
  }

  if (value.length > max) {
    errors.push(`${label || key} must be at most ${max} characters`);
    return undefined;
  }

  return value;
};

const compact = (object) =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined)
  );

const buildProfile = (body, errors, { required }) => {
  const data = {};
  const allowClear = !required;

  const has = (source, key) => Object.prototype.hasOwnProperty.call(source || {}, key);
  const wantsClear = (source, key) => allowClear && has(source, key) && isEmpty(source[key]);

  const name = pickString(body, "name", { max: 100, label: "Name" }, errors);
  if (name !== undefined) {
    if (name.length < 2) errors.push("Name must be at least 2 characters");
    data.name = name;
  } else if (required) {
    errors.push("Name is required");
  }

  const email = pickString(body, "email", { max: 150, label: "Email" }, errors);
  if (email !== undefined) {
    if (!EMAIL_REGEX.test(email)) errors.push("Enter a valid email address");
    data.email = email.toLowerCase();
  } else if (required) {
    errors.push("Email is required");
  }

  const role = clean(body.role);
  if (!isEmpty(role)) {
    if (!STAFF_ROLES.includes(role)) errors.push("Role must be Manager or Staff");
    else data.role = role;
  } else if (required) {
    errors.push("Role is required");
  }

  const phone = pickString(body, "phone", { max: 20, label: "Phone" }, errors);
  if (phone !== undefined) {
    if (!PHONE_REGEX.test(phone)) errors.push("Enter a valid phone number");
    data.phone = phone;
  } else if (wantsClear(body, "phone")) {
    data.phone = "";
  }

  const department = clean(body.department);
  if (!isEmpty(department)) {
    if (!DEPARTMENTS.includes(department)) errors.push("Invalid department");
    else data.department = department;
  } else if (wantsClear(body, "department")) {
    data.department = "";
  }

  const designation = pickString(body, "designation", { max: 100, label: "Designation" }, errors);
  if (designation !== undefined) data.designation = designation;
  else if (wantsClear(body, "designation")) data.designation = "";

  const gender = clean(body.gender);
  if (!isEmpty(gender)) {
    if (!GENDERS.includes(gender)) errors.push("Invalid gender");
    else data.gender = gender;
  } else if (wantsClear(body, "gender")) {
    data.gender = "";
  }

  if (!isEmpty(body.dateOfBirth)) {
    data.dateOfBirth = parseDate(body.dateOfBirth, "Date of birth", errors, { notFuture: true });
  } else if (wantsClear(body, "dateOfBirth")) {
    data.dateOfBirth = null;
  }

  if (!isEmpty(body.joiningDate)) {
    data.joiningDate = parseDate(body.joiningDate, "Joining date", errors);
  } else if (wantsClear(body, "joiningDate")) {
    data.joiningDate = null;
  }

  if (body.address && typeof body.address === "object") {
    const pick = (key, max, label) => pickString(body.address, key, { max, label }, errors);
    const address = {
      line1: pick("line1", 200, "Address"),
      city: pick("city", 80, "City"),
      state: pick("state", 80, "State"),
      pincode: pick("pincode", 12, "Pincode"),
    };

    if (allowClear) {
      data.address = {
        line1: address.line1 ?? "",
        city: address.city ?? "",
        state: address.state ?? "",
        pincode: address.pincode ?? "",
      };
    } else {
      const filled = compact(address);
      if (Object.keys(filled).length > 0) data.address = filled;
    }
  }

  if (body.emergencyContact && typeof body.emergencyContact === "object") {
    const pick = (key, max, label) => pickString(body.emergencyContact, key, { max, label }, errors);
    const contact = {
      name: pick("name", 100, "Emergency contact name"),
      phone: pick("phone", 20, "Emergency contact phone"),
      relation: pick("relation", 50, "Emergency contact relation"),
    };

    if (contact.phone && !PHONE_REGEX.test(contact.phone)) {
      errors.push("Enter a valid emergency contact phone number");
    }

    if (allowClear) {
      data.emergencyContact = {
        name: contact.name ?? "",
        phone: contact.phone ?? "",
        relation: contact.relation ?? "",
      };
    } else {
      const filled = compact(contact);
      if (Object.keys(filled).length > 0) data.emergencyContact = filled;
    }
  }

  const proof = body.idProof;
  if (proof && typeof proof === "object") {
    const type = clean(proof.type);
    const number = pickString(proof, "number", { max: 30, label: "ID number" }, errors);

    if (isEmpty(type) && !number) {
      if (allowClear) data.idProof = { type: "", number: "" };
    } else if (isEmpty(type) || !number) {
      errors.push("Select the ID type and enter the ID number together");
    } else if (!ID_TYPES.includes(type)) {
      errors.push("Invalid ID proof type");
    } else {
      data.idProof = { type, number };
    }
  } else if (allowClear && has(body, "idProof") && proof === null) {
    data.idProof = { type: "", number: "" };
  }

  return compact(data);
};

const fail = (next, errors) => next(new ApiError(400, errors[0]));

/* ------------------------------ Middlewares ------------------------------ */

export const validateCreateStaff = (req, res, next) => {
  const errors = [];
  const body = req.body || {};

  const data = buildProfile(body, errors, { required: true });
  validatePasswordValue(body.password, errors);

  if (errors.length) return fail(next, errors);

  req.body = { ...data, password: body.password };
  return next();
};

export const validateUpdateStaff = (req, res, next) => {
  const errors = [];
  const body = req.body || {};

  const data = buildProfile(body, errors, { required: false });

  if (errors.length) return fail(next, errors);

  if (Object.keys(data).length === 0) {
    return next(new ApiError(400, "No valid fields to update"));
  }

  req.body = data;
  return next();
};

export const validateResetPassword = (req, res, next) => {
  const errors = [];
  validatePasswordValue(req.body?.password, errors, "New password");

  if (errors.length) return fail(next, errors);

  req.body = { password: req.body.password };
  return next();
};

export const validateStatus = (req, res, next) => {
  const { isActive } = req.body || {};

  if (typeof isActive !== "boolean") {
    return next(new ApiError(400, "isActive must be true or false"));
  }

  req.body = { isActive };
  return next();
};

export const validateObjectId = (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new ApiError(400, "Invalid staff id"));
  }
  return next();
};