import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as frontdeskService from "./frontdesk.service.js";

export const getOverview = asyncHandler(async (req, res) => {
  const overview = await frontdeskService.getOverview();
  res.status(200).json(new ApiResponse(200, "Front desk overview fetched", overview));
});

export const checkIn = asyncHandler(async (req, res) => {
  const booking = await frontdeskService.checkIn(req.params.id);
  res.status(200).json(new ApiResponse(200, "Guest checked in", { booking }));
});

export const checkOut = asyncHandler(async (req, res) => {
  const booking = await frontdeskService.checkOut(req.params.id, req.body);
  res.status(200).json(new ApiResponse(200, "Guest checked out", { booking }));
});