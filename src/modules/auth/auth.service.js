import User from "../users/users.model.js";
import RefreshToken from "./refreshToken.model.js";
import ApiError from "../../utils/ApiError.js";
import { ROLES } from "../../constants/roles.js";
import { normalizePhone } from "../guests/guests.service.js";
import Guest from "../guests/guests.model.js";
import { hashPassword, comparePassword } from "../../utils/hashPassword.js";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
} from "../../utils/generateToken.js";

const sanitizeUser = (user) => {
  const obj = user.toObject();
  delete obj.password;
  delete obj.__v;
  return obj;
};

const issueTokens = async (user, meta = {}) => {
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  const { exp } = verifyRefreshToken(refreshToken);

  await RefreshToken.create({
    user: user._id,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(exp * 1000),
    userAgent: meta.userAgent || "",
    ip: meta.ip || "",
  });

  return { accessToken, refreshToken };
};




export const guestSignup = async (data, meta) => {
  const email = String(data.email || "").trim().toLowerCase();
  const phone = normalizePhone(data.phone);

  if (!phone) {
    throw new ApiError(400, "Phone number is required");
  }

  const exists = await User.findOne({ email });
  if (exists) {
    throw new ApiError(409, "Email already registered");
  }

  const existingGuest = await Guest.findOne({ phone });
  if (existingGuest) {
    throw new ApiError(
      409,
      "Phone number already linked to a guest profile"
    );
  }

  let guest;

  try {
    
    const user = await User.create({
      name: data.name,
      email,
      phone,
      password: await hashPassword(data.password),
      role: ROLES.GUEST,
    });

    
    guest = await Guest.create({
      name: data.name,
      email,
      phone,
      gender: data.gender || "male",
      dateOfBirth: data.dateOfBirth || null,
      address: data.address?.line1 || data.address || "",
      city: data.address?.city || data.city || "",
      state: data.address?.state || data.state || "",
      country: data.country || "India",
      user: user._id,
    });

    
    user.guestId = guest._id;
    await user.save();

    const tokens = await issueTokens(user, meta);

    return {
      user: sanitizeUser(user),
      ...tokens,
    };
  } catch (error) {
    
    if (guest?._id) {
      await Guest.deleteOne({ _id: guest._id });
    }

    if (error.code === 11000) {
      throw new ApiError(409, "Email or phone number already registered");
    }

    throw error;
  }
};



export const login = async ({ email, password }, meta) => {
  const user = await User.findOne({ email }).select("+password");

  if (!user || !(await comparePassword(password, user.password))) {
    throw new ApiError(401, "Invalid email or password");
  }

  if (!user.isActive) {
    throw new ApiError(403, "Your account is deactivated");
  }

  user.lastLoginAt = new Date();
  await user.save();

  const tokens = await issueTokens(user, meta);
  return { user: sanitizeUser(user), ...tokens };
};

export const refresh = async (oldToken, meta) => {
  if (!oldToken) throw new ApiError(401, "Refresh token missing");

  let decoded;
  try {
    decoded = verifyRefreshToken(oldToken);
  } catch {
    throw new ApiError(401, "Invalid or expired refresh token");
  }

  const stored = await RefreshToken.findOneAndDelete({
    tokenHash: hashToken(oldToken),
  });
  if (!stored) throw new ApiError(401, "Session expired, please login again");

  const user = await User.findById(decoded.id);
  if (!user) throw new ApiError(401, "User no longer exists");
  if (!user.isActive) throw new ApiError(403, "Your account is deactivated");

  const tokens = await issueTokens(user, meta);
  return { user: sanitizeUser(user), ...tokens };
};

export const logout = async (token) => {
  if (!token) return;
  await RefreshToken.deleteOne({ tokenHash: hashToken(token) });
};

export const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId).select("+password");
  if (!user) throw new ApiError(404, "User not found");

  const match = await comparePassword(currentPassword, user.password);
  if (!match) throw new ApiError(400, "Current password is incorrect");

  user.password = await hashPassword(newPassword);
  await user.save();

  await RefreshToken.deleteMany({ user: user._id });
};