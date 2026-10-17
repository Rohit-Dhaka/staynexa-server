
import * as reviewService from "./reviews.service.js";

const send = (res, statusCode, message, data) =>
  res.status(statusCode).json({ success: true, statusCode, message, data });

const handle = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export const createReview = handle(async (req, res) => {
  const review = await reviewService.createReview(req.body, req.user._id);
  return send(res, 201, "Review added successfully", { review });
});

export const listReviews = handle(async (req, res) => {
  const data = await reviewService.listReviews(req.query);
  return send(res, 200, "Reviews fetched successfully", data);
});

export const getReviewSummary = handle(async (req, res) => {
  const summary = await reviewService.getReviewSummary();
  return send(res, 200, "Summary fetched successfully", { summary });
});

export const replyToReview = handle(async (req, res) => {
  const review = await reviewService.replyToReview(
    req.params.id,
    req.body.text,
    req.user._id
  );
  return send(res, 200, "Reply saved", { review });
});

export const updateReviewStatus = handle(async (req, res) => {
  const review = await reviewService.setReviewStatus(req.params.id, req.body.status);
  return send(res, 200, "Review status updated", { review });
});

export const deleteReview = handle(async (req, res) => {
  await reviewService.deleteReview(req.params.id);
  return send(res, 200, "Review deleted successfully", null);
});