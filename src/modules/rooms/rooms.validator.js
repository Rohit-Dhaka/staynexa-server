import { z } from "zod";
import { ROOM_STATUS } from "../../constants/status.js";

const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const BED_TYPES = ["single", "double", "queen", "king", "twin"];

const roomTypeFields = {
  name: z.string().trim().min(2, "Name is too short").max(80),
  description: z.string().trim().max(1000).optional(),
  basePrice: z.coerce.number().min(0, "Price cannot be negative"),
  capacity: z.object({
    adults: z.coerce.number().int().min(1),
    children: z.coerce.number().int().min(0).optional(),
  }),
  bedType: z.enum(BED_TYPES),
  sizeSqFt: z.coerce.number().min(0).optional(),
  amenities: z.array(z.string().trim().min(1)).optional(),
  isActive: z.boolean().optional(),
};

export const createRoomTypeSchema = z.object({
  name: roomTypeFields.name,
  description: roomTypeFields.description,
  basePrice: roomTypeFields.basePrice,
  capacity: roomTypeFields.capacity,
  bedType: roomTypeFields.bedType.optional(),
  sizeSqFt: roomTypeFields.sizeSqFt,
  amenities: roomTypeFields.amenities,
});

export const updateRoomTypeSchema = z
  .object(roomTypeFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  });

export const createRoomSchema = z.object({
  roomNumber: z.string().trim().min(1, "Room number is required").max(20),
  floor: z.coerce.number().int().min(0),
  roomType: objectId,
  status: z.enum(Object.values(ROOM_STATUS)).optional(),
  priceOverride: z.coerce.number().min(0).nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const updateRoomSchema = z
  .object({
    roomNumber: z.string().trim().min(1).max(20),
    floor: z.coerce.number().int().min(0),
    roomType: objectId,
    priceOverride: z.coerce.number().min(0).nullable(),
    notes: z.string().trim().max(500),
    isActive: z.boolean(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  });

export const updateRoomStatusSchema = z.object({
  status: z.enum(Object.values(ROOM_STATUS)),
});