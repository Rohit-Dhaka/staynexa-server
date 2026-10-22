import mongoose from "mongoose";
import ApiError from "../../utils/ApiError.js";
import { ID_PROOF_TYPE } from "../../constants/status.js";

/*
 * Self-contained validation (no Joi / Zod needed). Each validator checks
 * req.body and replaces it with a cleaned copy that has only allowed fields.
 */

const GENDERS = ["male", "female", "other"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const clean = (value) => (typeof value === "string" ? value.trim() : value);

const isEmpty = (value) =>
  value === undefined || value === null || clean(value) === "";

const text = (source, key, label, max, errors) => {
  const value = clean(source?.[key]);
  if (isEmpty(value)) return undefined;

  if (typeof value !== "string") {
    errors.push(`${label} must be text`);
    return undefined;
  }

  if (value.length > max) {
    errors.push(`${label} must be at most ${max} characters`);
    return undefined;
  }

  return value;
};

const compact = (object) =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined)
  );

export const validateObjectId = (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new ApiError(400, "Invalid guest id"));
  }
  return next();
};

export const validateUpdateGuest = (req, res, next) => {
  const errors = [];
  const body = req.body || {};
  const data = {};

  const name = text(body, "name", "Name", 100, errors);
  if (name !== undefined) {
    if (name.length < 2) errors.push("Name must be at least 2 characters");
    data.name = name;
  }

  const phone = text(body, "phone", "Phone", 20, errors);
  if (phone !== undefined) {
    if (!PHONE_REGEX.test(phone)) errors.push("Enter a valid phone number");
    data.phone = phone;
  }

  const email = text(body, "email", "Email", 150, errors);
  if (email !== undefined) {
    if (!EMAIL_REGEX.test(email)) errors.push("Enter a valid email address");
    data.email = email.toLowerCase();
  }

  const gender = clean(body.gender);
  if (!isEmpty(gender)) {
    if (!GENDERS.includes(gender)) errors.push("Invalid gender");
    else data.gender = gender;
  }

  if (!isEmpty(body.dateOfBirth)) {
    const date = new Date(body.dateOfBirth);
    if (Number.isNaN(date.getTime())) errors.push("Date of birth is not valid");
    else if (date > new Date()) errors.push("Date of birth cannot be in the future");
    else data.dateOfBirth = date;
  }

  data.address = text(body, "address", "Address", 200, errors);
  data.city = text(body, "city", "City", 80, errors);
  data.state = text(body, "state", "State", 80, errors);
  data.country = text(body, "country", "Country", 80, errors);
  data.notes = text(body, "notes", "Notes", 500, errors);

  if (body.idProof && typeof body.idProof === "object") {
    const type = clean(body.idProof.type);
    const number = text(body.idProof, "number", "ID number", 40, errors);

    if (!isEmpty(type) && !Object.values(ID_PROOF_TYPE).includes(type)) {
      errors.push("Invalid ID proof type");
    } else if (!isEmpty(type) || number) {
      if (isEmpty(type) || !number) {
        errors.push("Select the ID type and enter the ID number together");
      } else {
        data.idProof = { type, number, verified: Boolean(body.idProof.verified) };
      }
    }
  }

  if (errors.length) return next(new ApiError(400, errors[0]));

  const cleaned = compact(data);

  if (Object.keys(cleaned).length === 0) {
    return next(new ApiError(400, "No valid fields to update"));
  }

  req.body = cleaned;
  return next();
};

export const validateFlags = (req, res, next) => {
  const body = req.body || {};
  const data = {};

  if (body.isVip !== undefined) {
    if (typeof body.isVip !== "boolean") {
      return next(new ApiError(400, "isVip must be true or false"));
    }
    data.isVip = body.isVip;
  }

  if (body.isBlacklisted !== undefined) {
    if (typeof body.isBlacklisted !== "boolean") {
      return next(new ApiError(400, "isBlacklisted must be true or false"));
    }
    data.isBlacklisted = body.isBlacklisted;

    const errors = [];
    const reason = text(body, "blacklistReason", "Blacklist reason", 300, errors);
    if (errors.length) return next(new ApiError(400, errors[0]));

    if (body.isBlacklisted && !reason) {
      return next(new ApiError(400, "Enter a reason for blacklisting this guest"));
    }

    if (reason) data.blacklistReason = reason;
  }

  if (Object.keys(data).length === 0) {
    return next(new ApiError(400, "Nothing to update"));
  }

  req.body = data;
  return next();
};

export const validateCreateGuest = (req, res, next) => {
  const body = req.body || {};
  if (isEmpty(body.name)) return next(new ApiError(400, "Name is required"));
  if (isEmpty(body.phone)) return next(new ApiError(400, "Phone number is required"));
  return validateUpdateGuest(req, res, next);
};

export const validateStatus = (req, res, next) => {
  if (typeof req.body?.isActive !== "boolean") {
    return next(new ApiError(400, "isActive must be true or false"));
  }
  req.body = { isActive: req.body.isActive };
  return next();
};