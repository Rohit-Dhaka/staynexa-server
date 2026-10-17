import { Router } from "express";
import * as roomsController from "./rooms.controller.js";
import {
  createRoomTypeSchema,
  updateRoomTypeSchema,
  createRoomSchema,
  updateRoomSchema,
  updateRoomStatusSchema,
} from "./rooms.validator.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import { ROLES } from "../../constants/roles.js";
import { uploadRoomTypeImages, parseJsonData } from "../../middlewares/upload.middleware.js";

const router = Router();

const managers = [ROLES.SUPER_ADMIN, ROLES.MANAGER];
const internal = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];

router.use(protect);

router.get("/types", authorize(...internal), roomsController.listRoomTypes);
router.post(
  "/types",
  authorize(...managers),
  uploadRoomTypeImages, parseJsonData,
  validate(createRoomTypeSchema),
  roomsController.createRoomType
);
router.get("/types/:id", authorize(...internal), roomsController.getRoomType);
router.patch(
  "/types/:id",
  authorize(...managers),
  uploadRoomTypeImages, parseJsonData,
  validate(updateRoomTypeSchema),
  roomsController.updateRoomType
);
router.delete("/types/:id", authorize(...managers), roomsController.deleteRoomType);

router.get("/summary", authorize(...internal), roomsController.getRoomsSummary);

router.get("/", authorize(...internal), roomsController.listRooms);
router.post(
  "/",
  authorize(...managers),
  validate(createRoomSchema),
  roomsController.createRoom
);

router.get("/:id", authorize(...internal), roomsController.getRoom);
router.patch(
  "/:id",
  authorize(...managers),
  validate(updateRoomSchema),
  roomsController.updateRoom
);
router.patch(
  "/:id/status",
  authorize(...internal),
  validate(updateRoomStatusSchema),
  roomsController.updateRoomStatus
);
router.delete("/:id", authorize(...managers), roomsController.deleteRoom);

export default router;