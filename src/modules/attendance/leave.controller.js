import * as leave from "./leave.service.js";
import { handle } from "../../utils/handle.js";

export const apply = handle(
  async (req) => ({
    data: await leave.applyLeave(req.body, req.user),
    message: "Leave request bhej di gayi",
  }),
  201
);

export const list = handle(async (req) => ({
  data: await leave.listLeaves(req.query, req.user),
}));

export const getOne = handle(async (req) => ({
  data: await leave.getLeave(req.params.id, req.user),
}));

export const review = handle(async (req) => ({
  data: await leave.reviewLeave(req.params.id, req.body, req.user),
  message: "Leave request review ho gayi",
}));

export const cancel = handle(async (req) => ({
  data: await leave.cancelLeave(req.params.id, req.body, req.user),
  message: "Leave cancel ho gayi",
}));

export const myBalance = handle(async (req) => ({
  data: await leave.getBalance(req.query, req.user),
}));

export const allBalances = handle(async (req) => ({
  data: await leave.listBalances(req.query, req.user),
}));

export const adjustBalance = handle(async (req) => ({
  data: await leave.adjustBalance(req.body, req.user),
  message: "Leave balance update ho gaya",
}));