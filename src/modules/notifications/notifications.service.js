import mongoose from "mongoose";
import Notification from "./notifications.model.js";
import User from "../users/users.model.js";

const CATEGORIES = new Set(["booking", "attendance", "payroll", "staff", "guest", "finance", "system"]);
const safeLink = (link) => {
  if (!link) return null;
  const value = String(link).trim();
  // Only app-relative paths are allowed; prevent javascript:/external URL links.
  return value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 300) : null;
};

export const createNotification = async ({ recipient, title, message, category = "system", link = null, metadata = {} }) => {
  if (!recipient || !mongoose.isValidObjectId(recipient)) throw new Error("A valid notification recipient is required");
  if (!String(title || "").trim() || !String(message || "").trim()) throw new Error("Notification title and message are required");
  return Notification.create({
    recipient,
    title: String(title).trim(),
    message: String(message).trim(),
    category: CATEGORIES.has(category) ? category : "system",
    link: safeLink(link),
    metadata: metadata && typeof metadata === "object" ? metadata : {},
  });
};

export const notifyRoles = async ({ roles, title, message, category = "system", link = null, metadata = {} }) => {
  const roleList = [...new Set((roles || []).filter(Boolean))];
  if (!roleList.length) return { created: 0 };
  const users = await User.find({ role: { $in: roleList }, isActive: { $ne: false } }).select("_id").lean();
  if (!users.length) return { created: 0 };
  const docs = users.map((user) => ({ recipient: user._id, title, message, category, link: safeLink(link), metadata }));
  const created = await Notification.insertMany(docs, { ordered: false });
  return { created: created.length };
};

export const listMyNotifications = async (userId, query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const filter = { recipient: userId };
  if (query.unread === "true") filter.readAt = null;
  if (CATEGORIES.has(query.category)) filter.category = query.category;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: userId, readAt: null }),
  ]);
  return {
    items: items.map((item) => ({ ...item, read: Boolean(item.readAt) })),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    unreadCount,
  };
};

export const markNotificationRead = async (userId, notificationId) => {
  if (!mongoose.isValidObjectId(notificationId)) throw Object.assign(new Error("Invalid notification id"), { statusCode: 400 });
  const item = await Notification.findOneAndUpdate(
    { _id: notificationId, recipient: userId, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true }
  ).lean();
  if (item) return { ...item, read: true };
  const existing = await Notification.findOne({ _id: notificationId, recipient: userId }).lean();
  if (!existing) throw Object.assign(new Error("Notification not found"), { statusCode: 404 });
  return { ...existing, read: Boolean(existing.readAt) };
};

export const markAllNotificationsRead = async (userId) => {
  const result = await Notification.updateMany({ recipient: userId, readAt: null }, { $set: { readAt: new Date() } });
  return { modifiedCount: result.modifiedCount ?? result.nModified ?? 0 };
};

export const deleteMyNotification = async (userId, notificationId) => {
  if (!mongoose.isValidObjectId(notificationId)) throw Object.assign(new Error("Invalid notification id"), { statusCode: 400 });
  const result = await Notification.deleteOne({ _id: notificationId, recipient: userId });
  if (!result.deletedCount) throw Object.assign(new Error("Notification not found"), { statusCode: 404 });
  return { deleted: true };
};

export const clearReadNotifications = async (userId) => {
  const result = await Notification.deleteMany({ recipient: userId, readAt: { $ne: null } });
  return { deletedCount: result.deletedCount || 0 };
};
