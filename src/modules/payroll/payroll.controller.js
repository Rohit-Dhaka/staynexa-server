import * as salary from "./salary.service.js";
import * as payroll from "./payroll.service.js";
import { handle } from "../../utils/handle.js";

export const listStructures = handle(async (req) => ({ data: await salary.listCurrentStructures(req.user) }));

export const structureHistory = handle(async (req) => ({
  data: await salary.getStructureHistory(req.params.userId, req.user),
}));

export const createStructure = handle(
  async (req) => ({
    data: await salary.createStructure(req.body, req.user),
    message: "Salary structure saved successfully",
  }),
  201
);

export const updateStructure = handle(async (req) => ({
  data: await salary.updateStructure(req.params.id, req.body, req.user),
  message: "Salary structure updated successfully",
}));

export const deleteStructure = handle(async (req) => ({
  data: await salary.deleteStructure(req.params.id, req.user),
  message: "Salary structure removed successfully",
}));

export const getSettings = handle(async (req) => ({ data: await salary.getPayrollSettings(req.user) }));

export const updateSettings = handle(async (req) => ({
  data: await salary.updatePayrollSettings(req.body, req.user),
  message: "Payroll rules updated successfully",
}));

export const listAdvances = handle(async (req) => ({ data: await salary.listAdvances(req.query, req.user) }));

export const createAdvance = handle(
  async (req) => ({
    data: await salary.createAdvance(req.body, req.user),
    message: "Salary advance recorded successfully",
  }),
  201
);

export const updateAdvance = handle(async (req) => ({
  data: await salary.updateAdvance(req.params.id, req.body, req.user),
  message: "Salary advance updated successfully",
}));

export const cancelAdvance = handle(async (req) => ({
  data: await salary.cancelAdvance(req.params.id, req.body.reason, req.user),
  message: "Salary advance cancelled",
}));

export const repayAdvance = handle(async (req) => ({
  data: await salary.repayAdvance(req.params.id, req.body, req.user),
  message: "Repayment recorded successfully",
}));

export const summary = handle(async (req) => ({ data: await payroll.getPeriodSummary(req.query, req.user) }));

export const generate = handle(async (req) => ({
  data: await payroll.generatePayroll(req.body, req.user),
  message: "Payroll generated",
}));

export const approvePeriod = handle(async (req) => ({
  data: await payroll.approvePeriod(req.body, req.user),
  message: "Payroll approved",
}));

export const payPeriod = handle(async (req) => ({
  data: await payroll.payPeriod(req.body, req.user),
  message: "Salaries marked as paid",
}));

export const listPayslips = handle(async (req) => ({ data: await payroll.listPayslips(req.query, req.user) }));

export const getPayslip = handle(async (req) => ({ data: await payroll.getPayslip(req.params.id, req.user) }));

export const addLine = handle(
  async (req) => ({
    data: await payroll.addLine(req.params.id, req.body, req.user),
    message: "Line added successfully",
  }),
  201
);

export const removeLine = handle(async (req) => ({
  data: await payroll.removeLine(req.params.id, req.params.lineId, req.user),
  message: "Line removed successfully",
}));

export const approvePayslip = handle(async (req) => ({
  data: await payroll.approvePayslip(req.params.id, req.body, req.user),
  message: "Payslip approved",
}));

export const payPayslip = handle(async (req) => ({
  data: await payroll.payPayslip(req.params.id, req.body, req.user),
  message: "Payslip marked as paid",
}));

export const cancelPayslip = handle(async (req) => ({
  data: await payroll.cancelPayslip(req.params.id, req.body, req.user),
  message: "Payslip cancelled",
}));

export const reopenPayslip = handle(async (req) => ({
  data: await payroll.reopenPayslip(req.params.id, req.user),
  message: "Payslip reopened as a draft",
}));