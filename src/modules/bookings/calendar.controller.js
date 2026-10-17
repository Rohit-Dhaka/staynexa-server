import * as calendar from "./calendar.service.js";
import { handle } from "../../utils/handle.js";

export const month = handle(async (req) => ({
  data: await calendar.getMonthCalendar(req.query),
}));

export const timeline = handle(async (req) => ({
  data: await calendar.getTimeline(req.query),
}));

export const day = handle(async (req) => ({
  data: await calendar.getDayView(req.query),
}));

export const availability = handle(async (req) => ({
  data: await calendar.getAvailabilityGrid(req.query),
}));