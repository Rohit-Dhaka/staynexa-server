
import * as requestService from "./guestServices.service.js";

const send = (res, statusCode, message, data) =>
  res.status(statusCode).json({
    success: true,
    statusCode,
    message,
    data,
  });

const handle = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);



export const createRequest = handle(async (req, res) => {
  const request = await requestService.createRequest(
    req.body,
    req.user._id
  );

  return send(res, 201, "Request created successfully", {
    request,
  });
});

export const listRequests = handle(async (req, res) => {
  const data = await requestService.listRequests(req.query);

  return send(res, 200, "Requests fetched successfully", data);
});

export const getRequestSummary = handle(async (req, res) => {
  const summary = await requestService.getRequestSummary();

  return send(res, 200, "Summary fetched successfully", {
    summary,
  });
});

export const updateRequest = handle(async (req, res) => {
  const request = await requestService.updateRequest(
    req.params.id,
    req.body
  );

  return send(res, 200, "Request updated successfully", {
    request,
  });
});

export const updateRequestStatus = handle(async (req, res) => {
  const request = await requestService.setRequestStatus(
    req.params.id,
    req.body.status
  );

  return send(res, 200, "Request status updated", {
    request,
  });
});

export const deleteRequest = handle(async (req, res) => {
  await requestService.deleteRequest(req.params.id);

  return send(res, 200, "Request deleted successfully", null);
});



export const createMyRequest = handle(async (req, res) => {
  const request = await requestService.createMyRequest(
    req.body,
    req.user._id
  );

  return send(
    res,
    201,
    "Service request submitted successfully",
    { request }
  );
});

export const getMyRequests = handle(async (req, res) => {
  const requests = await requestService.listMyRequests(
    req.user._id
  );

  return send(
    res,
    200,
    "Your service requests fetched successfully",
    { requests }
  );
});

export const cancelMyRequest = handle(async (req, res) => {
  const request = await requestService.cancelMyRequest(
    req.params.id,
    req.user._id
  );

  return send(
    res,
    200,
    "Service request cancelled successfully",
    { request }
  );
});
