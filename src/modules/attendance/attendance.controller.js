import * as attendance from "./attendance.service.js";
import { handle } from "../../utils/handle.js";

export const myToday = handle(async (req) => ({
  data: await attendance.getMyToday(req.user),
}));

export const clockIn = handle(async (req) => ({
  data: await attendance.clockIn(req.user),
  message: "Clock-in ho gaya",
}));

export const clockOut = handle(async (req) => ({
  data: await attendance.clockOut(req.user),
  message: "Clock-out ho gaya",
}));

export const dailySheet = handle(async (req) => ({
  data: await attendance.getDailySheet(req.query, req.user),
}));

export const monthlySheet = handle(async (req) => ({
  data: await attendance.getMonthlySheet(req.query, req.user),
}));

export const list = handle(async (req) => ({
  data: await attendance.listAttendance(req.query, req.user),
}));

export const mark = handle(async (req) => ({
  data: await attendance.markAttendance(req.body, req.user),
  message: "Attendance save ho gayi",
}));

export const bulk = handle(async (req) => ({
  data: await attendance.bulkMark(req.body, req.user),
  message: "Attendance mark ho gayi",
}));

export const getSettings = handle(async () => ({
  data: await attendance.getSettings(),
}));

export const updateSettings = handle(async (req) => ({
  data: await attendance.updateSettings(req.body, req.user),
  message: "Settings update ho gayi",
}));

export const listHolidays = handle(async (req) => ({
  data: await attendance.listHolidays(req.query),
}));

export const createHoliday = handle(
  async (req) => ({
    data: await attendance.createHoliday(req.body, req.user),
    message: "Holiday add ho gaya",
  }),
  201
);

export const updateHoliday = handle(async (req) => ({
  data: await attendance.updateHoliday(req.params.id, req.body, req.user),
  message: "Holiday update ho gaya",
}));

export const deleteHoliday = handle(async (req) => ({
  data: await attendance.deleteHoliday(req.params.id, req.user),
  message: "Holiday hata diya",
}));

export const lockMonth = handle(async (req) => ({
  data: await attendance.lockMonth(req.body, req.user),
  message: "Mahina lock ho gaya",
}));

export const unlockMonth = handle(async (req) => ({
  data: await attendance.unlockMonth(req.body, req.user),
  message: "Mahina unlock ho gaya",
}));