import User from "./users.model.js";
import RefreshToken from "../auth/refreshToken.model.js";
import ApiError from "../../utils/ApiError.js";
import { INTERNAL_ROLES } from "../../constants/roles.js";
import { hashPassword } from "../../utils/hashPassword.js";
import { buildPaginationMeta } from "../../utils/pagination.js";

const findStaffOrFail = async (id) => {
  const user = await User.findOne({ _id: id, role: { $in: INTERNAL_ROLES } });
  if (!user) throw new ApiError(404, "Staff member not found");
  return user;
};

export const createStaff = async (data, createdBy) => {
  const exists = await User.findOne({ email: data.email });
  if (exists) throw new ApiError(409, "Email already registered");

  const user = await User.create({
    name: data.name,
    email: data.email,
    phone: data.phone,
    role: data.role,
    password: await hashPassword(data.password),
    createdBy,
  });

  const obj = user.toObject();
  delete obj.password;
  delete obj.__v;
  return obj;
};

export const listStaff = async ({ page, limit, skip }, query) => {
  const filter = { role: { $in: INTERNAL_ROLES } };

  if (query.role && INTERNAL_ROLES.includes(query.role)) {
    filter.role = query.role;
  }

  if (query.isActive === "true") filter.isActive = true;
  if (query.isActive === "false") filter.isActive = false;

  if (query.search) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const regex = new RegExp(escaped, "i");
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(total, page, limit) };
};

export const getStaffById = async (id) => findStaffOrFail(id);

export const updateStaff = async (id, data) => {
  const user = await findStaffOrFail(id);
  Object.assign(user, data);
  await user.save();
  return user;
};

export const setStaffActive = async (id, isActive) => {
  const user = await findStaffOrFail(id);
  user.isActive = isActive;
  await user.save();

  if (!isActive) {
    await RefreshToken.deleteMany({ user: user._id });
  }

  return user;
};

export const resetStaffPassword = async (id, newPassword) => {
  const user = await findStaffOrFail(id);
  user.password = await hashPassword(newPassword);
  await user.save();

  await RefreshToken.deleteMany({ user: user._id });
};

export const deleteStaff = async (id) => {
  const user = await findStaffOrFail(id);
  await RefreshToken.deleteMany({ user: user._id });
  await user.deleteOne();
};