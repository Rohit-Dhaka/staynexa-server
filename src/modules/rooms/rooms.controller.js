import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as roomsService from "./rooms.service.js";

export const createRoomType = asyncHandler(async (req, res) => {
  console.log("files:", req.files?.length, "body:", req.body);
  const roomType = await roomsService.createRoomType(req.body, req.user._id, req.files) 
                        
  res
    .status(201)
    .json(new ApiResponse(201, "Room type created successfully", { roomType }));
});

export const listRoomTypes = asyncHandler(async (req, res) => {
  const result = await roomsService.listRoomTypes(req.query);
  res.status(200).json(new ApiResponse(200, "Room types fetched", result));
});

export const getRoomType = asyncHandler(async (req, res) => {
  const roomType = await roomsService.getRoomTypeById(req.params.id);
  res.status(200).json(new ApiResponse(200, "Room type fetched", { roomType }));
});

export const updateRoomType = asyncHandler(async (req, res) => {
  const roomType = await roomsService.updateRoomType(req.params.id, req.body);
  res.status(200).json(new ApiResponse(200, "Room type updated", { roomType }));
});

export const deleteRoomType = asyncHandler(async (req, res) => {
  await roomsService.deleteRoomType(req.params.id);
  res.status(200).json(new ApiResponse(200, "Room type deleted", null));
});

export const createRoom = asyncHandler(async (req, res) => {
  const room = await roomsService.createRoom(req.body, req.user._id);
  res.status(201).json(new ApiResponse(201, "Room created successfully", { room }));
});

export const listRooms = asyncHandler(async (req, res) => {
  const result = await roomsService.listRooms(req.query);
  res.status(200).json(new ApiResponse(200, "Rooms fetched", result));
});

export const getRoomsSummary = asyncHandler(async (req, res) => {
  const summary = await roomsService.getRoomsSummary();
  res.status(200).json(new ApiResponse(200, "Rooms summary fetched", { summary }));
});

export const getRoom = asyncHandler(async (req, res) => {
  const room = await roomsService.getRoomById(req.params.id);
  res.status(200).json(new ApiResponse(200, "Room fetched", { room }));
});

export const updateRoom = asyncHandler(async (req, res) => {
  const room = await roomsService.updateRoom(req.params.id, req.body);
  res.status(200).json(new ApiResponse(200, "Room updated", { room }));
});

export const updateRoomStatus = asyncHandler(async (req, res) => {
  const room = await roomsService.updateRoomStatus(req.params.id, req.body.status);
  res.status(200).json(new ApiResponse(200, "Room status updated", { room }));
});

export const deleteRoom = asyncHandler(async (req, res) => {
  await roomsService.deleteRoom(req.params.id);
  res.status(200).json(new ApiResponse(200, "Room deleted", null));
});