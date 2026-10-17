import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { refreshCookieOptions } from "../../utils/generateToken.js";
import { ROLES } from "../../constants/roles.js";
import * as authService from "./auth.service.js";

const GUEST_ROLES = [ROLES.GUEST];
const ADMIN_ROLES = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];

const COOKIE_NAME = "refreshToken";

const getMeta = (req) => ({
  userAgent: req.headers["user-agent"] || "",
  ip: req.ip || "",
});

const clearCookieOptions = {
  httpOnly: refreshCookieOptions.httpOnly,
  secure: refreshCookieOptions.secure,
  sameSite: refreshCookieOptions.sameSite,
  path: refreshCookieOptions.path,
};

export const guestSignup = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.guestSignup(
    req.body,
    getMeta(req)
  );

  res.cookie(COOKIE_NAME, refreshToken, refreshCookieOptions);
  res
    .status(201)
    .json(new ApiResponse(201, "Signup successful", { user, accessToken }));
});

const handleLogin = (allowedRoles) =>
  asyncHandler(async (req, res) => {
    const { user, accessToken, refreshToken } = await authService.login(
      req.body,
      getMeta(req),
      allowedRoles
    );

    res.cookie(COOKIE_NAME, refreshToken, refreshCookieOptions);
    res
      .status(200)
      .json(new ApiResponse(200, "Login successful", { user, accessToken }));
  });

export const refresh = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.refresh(
    req.cookies[COOKIE_NAME],
    getMeta(req)
  );

  res.cookie(COOKIE_NAME, refreshToken, refreshCookieOptions);
  res
    .status(200)
    .json(new ApiResponse(200, "Token refreshed", { user, accessToken }));
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.cookies[COOKIE_NAME]);

  res.clearCookie(COOKIE_NAME, clearCookieOptions);
  res.status(200).json(new ApiResponse(200, "Logged out successfully"));
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user._id, req.body);

  res.clearCookie(COOKIE_NAME, clearCookieOptions);
  res
    .status(200)
    .json(new ApiResponse(200, "Password changed, please login again"));
});

export const getMe = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, "Profile fetched", req.user));
});

export const login = handleLogin(GUEST_ROLES);
export const adminLogin = handleLogin(ADMIN_ROLES);