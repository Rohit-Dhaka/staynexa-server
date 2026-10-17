import * as service from "./notifications.service.js";
import { handle } from "../../utils/handle.js";

export const listMine = handle(async (req) => ({ data: await service.listMyNotifications(req.user._id || req.user.id, req.query) }));
export const markRead = handle(async (req) => ({ data: await service.markNotificationRead(req.user._id || req.user.id, req.params.id), message: "Notification marked as read" }));
export const markAllRead = handle(async (req) => ({ data: await service.markAllNotificationsRead(req.user._id || req.user.id), message: "Notifications marked as read" }));
export const removeOne = handle(async (req) => ({ data: await service.deleteMyNotification(req.user._id || req.user.id, req.params.id), message: "Notification deleted" }));
export const clearRead = handle(async (req) => ({ data: await service.clearReadNotifications(req.user._id || req.user.id), message: "Read notifications cleared" }));
