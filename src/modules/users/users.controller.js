import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { getPagination } from "../../utils/pagination.js";
import * as usersService from "./users.service.js";

export const createStaff = asyncHandler(async (req, res) => {
  const user = await usersService.createStaff(req.body, req.user._id);
  res.status(201).json(new ApiResponse(201, "Staff created successfully", user));
});

export const listStaff = asyncHandler(async (req, res) => {
  const pagination = getPagination(req.query);
  const { items, meta } = await usersService.listStaff(pagination, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, "Staff fetched successfully", { items, meta }));
});

export const getStaff = asyncHandler(async (req, res) => {
  const user = await usersService.getStaffById(req.params.id);
  res.status(200).json(new ApiResponse(200, "Staff fetched successfully", user));
});

export const updateStaff = asyncHandler(async (req, res) => {
  const user = await usersService.updateStaff(req.params.id, req.body);
  res.status(200).json(new ApiResponse(200, "Staff updated successfully", user));
});

export const activateStaff = asyncHandler(async (req, res) => {
  const user = await usersService.setStaffActive(req.params.id, true);
  res.status(200).json(new ApiResponse(200, "Staff activated", user));
});

export const deactivateStaff = asyncHandler(async (req, res) => {
  const user = await usersService.setStaffActive(req.params.id, false);
  res.status(200).json(new ApiResponse(200, "Staff deactivated", user));
});

export const resetStaffPassword = asyncHandler(async (req, res) => {
  await usersService.resetStaffPassword(req.params.id, req.body.newPassword);
  res.status(200).json(new ApiResponse(200, "Password reset successfully"));
});

export const deleteStaff = asyncHandler(async (req, res) => {
  await usersService.deleteStaff(req.params.id);
  res.status(200).json(new ApiResponse(200, "Staff deleted successfully"));
});