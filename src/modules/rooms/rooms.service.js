import RoomType from "./roomType.model.js";
import Room from './rooms.model.js';
import ApiError from "../../utils/ApiError.js";
import { ROOM_STATUS } from "../../constants/status.js";
import { getPagination, buildPaginationMeta } from "../../utils/pagination.js";
import { uploadImages, deleteImages } from "../../utils/cloudinaryUpload.js";

const MAX_IMAGES = 6;
const IMAGE_FOLDER = "hotel/room-types";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseBoolean = (value) => {
  if (value === undefined || value === "") return undefined;
  return value === true || value === "true";
};

/* ------------------------------ Room types ------------------------------ */

export const createRoomType = async (data, userId, files = []) => {
  const exists = await RoomType.findOne({ name: data.name });
  if (exists) throw new ApiError(409, "Room type with this name already exists");

  if (files.length > MAX_IMAGES) {
    throw new ApiError(400, `A room type can have at most ${MAX_IMAGES} images`);
  }

  const images = await uploadImages(files, IMAGE_FOLDER);

  return RoomType.create({ ...data, images, createdBy: userId });
};

export const listRoomTypes = async (query) => {
  const filter = {};

  if (query.search) {
    filter.name = { $regex: escapeRegex(query.search), $options: "i" };
  }

  const isActive = parseBoolean(query.isActive);
  if (isActive !== undefined) filter.isActive = isActive;

  const { page, limit, skip } = getPagination(query);

  const [roomTypes, total] = await Promise.all([
    RoomType.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    RoomType.countDocuments(filter),
  ]);

  return { roomTypes, meta: buildPaginationMeta(total, page, limit) };
};

export const getRoomTypeById = async (id) => {
  const roomType = await RoomType.findById(id);
  if (!roomType) throw new ApiError(404, "Room type not found");
  return roomType;
};

export const updateRoomType = async (id, data, files = []) => {
  const roomType = await getRoomTypeById(id);
  const { removeImages = [], ...rest } = data;

  if (rest.name && rest.name !== roomType.name) {
    const exists = await RoomType.findOne({
      name: rest.name,
      _id: { $ne: id },
    });
    if (exists) throw new ApiError(409, "Room type with this name already exists");
  }

  const kept = roomType.images.filter(
    (image) => !removeImages.includes(image.publicId)
  );

  if (kept.length + files.length > MAX_IMAGES) {
    throw new ApiError(400, `A room type can have at most ${MAX_IMAGES} images`);
  }

  const uploaded = await uploadImages(files, IMAGE_FOLDER);

  Object.assign(roomType, rest);
  roomType.images = [...kept, ...uploaded];
  await roomType.save();

  // Remove deleted images from Cloudinary only after the DB update succeeds
  await deleteImages(removeImages);

  return roomType;
};

export const deleteRoomType = async (id) => {
  const roomType = await getRoomTypeById(id);

  const inUse = await Room.countDocuments({ roomType: id });
  if (inUse > 0) {
    throw new ApiError(
      400,
      `Cannot delete: ${inUse} room(s) are using this room type`
    );
  }

  const publicIds = roomType.images.map((image) => image.publicId);

  await roomType.deleteOne();
  await deleteImages(publicIds);
};

/* --------------------------------- Rooms --------------------------------- */

export const createRoom = async (data, userId) => {
  const roomType = await RoomType.findById(data.roomType);
  if (!roomType) throw new ApiError(404, "Room type not found");
  if (!roomType.isActive) throw new ApiError(400, "Room type is inactive");

  const exists = await Room.findOne({ roomNumber: data.roomNumber });
  if (exists) throw new ApiError(409, "Room number already exists");

  const room = await Room.create({ ...data, createdBy: userId });
  return room.populate("roomType", "name basePrice capacity bedType");
};

export const listRooms = async (query) => {
  const filter = {};

  if (query.search) {
    filter.roomNumber = { $regex: escapeRegex(query.search), $options: "i" };
  }

  if (query.status) {
    if (!Object.values(ROOM_STATUS).includes(query.status)) {
      throw new ApiError(400, "Invalid room status");
    }
    filter.status = query.status;
  }

  if (query.roomType) filter.roomType = query.roomType;

  if (query.floor !== undefined && query.floor !== "") {
    filter.floor = Number(query.floor);
  }

  const isActive = parseBoolean(query.isActive);
  if (isActive !== undefined) filter.isActive = isActive;

  const { page, limit, skip } = getPagination(query);

  const [rooms, total] = await Promise.all([
    Room.find(filter)
      .populate("roomType", "name basePrice capacity bedType")
      .sort({ floor: 1, roomNumber: 1 })
      .skip(skip)
      .limit(limit),
    Room.countDocuments(filter),
  ]);

  return { rooms, meta: buildPaginationMeta(total, page, limit) };
};

export const getRoomsSummary = async () => {
  const rows = await Room.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const summary = Object.values(ROOM_STATUS).reduce((acc, status) => {
    acc[status] = 0;
    return acc;
  }, {});

  let total = 0;
  rows.forEach((row) => {
    summary[row._id] = row.count;
    total += row.count;
  });

  return { total, ...summary };
};

export const getRoomById = async (id) => {
  const room = await Room.findById(id).populate("roomType");
  if (!room) throw new ApiError(404, "Room not found");
  return room;
};

export const updateRoom = async (id, data) => {
  const room = await Room.findById(id);
  if (!room) throw new ApiError(404, "Room not found");

  if (data.roomNumber && data.roomNumber !== room.roomNumber) {
    const exists = await Room.findOne({
      roomNumber: data.roomNumber,
      _id: { $ne: id },
    });
    if (exists) throw new ApiError(409, "Room number already exists");
  }

  if (data.roomType && String(data.roomType) !== String(room.roomType)) {
    const roomType = await RoomType.findById(data.roomType);
    if (!roomType) throw new ApiError(404, "Room type not found");
    if (!roomType.isActive) throw new ApiError(400, "Room type is inactive");
  }

  Object.assign(room, data);
  await room.save();
  return room.populate("roomType", "name basePrice capacity bedType");
};

export const updateRoomStatus = async (id, status) => {
  const room = await Room.findById(id);
  if (!room) throw new ApiError(404, "Room not found");

  room.status = status;
  await room.save();
  return room.populate("roomType", "name basePrice capacity bedType");
};

export const deleteRoom = async (id) => {
  const room = await Room.findById(id);
  if (!room) throw new ApiError(404, "Room not found");

  if ([ROOM_STATUS.OCCUPIED, ROOM_STATUS.RESERVED].includes(room.status)) {
    throw new ApiError(400, "Cannot delete a room that is occupied or reserved");
  }

  await room.deleteOne();
};