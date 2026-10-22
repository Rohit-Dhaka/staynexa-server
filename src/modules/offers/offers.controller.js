
import * as service from "./offers.service.js";

const send = (res, message, data) =>
  res.status(200).json({
    success: true,
    statusCode: 200,
    message,
    data,
  });

export const listOffers = async (req, res, next) => {
  try {
    return send(res, "Offers fetched successfully", await service.listOffers(req.query));
  } catch (error) {
    next(error);
  }
};

export const getOffer = async (req, res, next) => {
  try {
    return send(res, "Offer fetched successfully", await service.getOfferById(req.params.id));
  } catch (error) {
    next(error);
  }
};

export const createOffer = async (req, res, next) => {
  try {
    const offer = await service.createOffer(req.body, req.user?._id);
    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Offer created successfully",
      data: offer,
    });
  } catch (error) {
    next(error);
  }
};

export const updateOffer = async (req, res, next) => {
  try {
    return send(res, "Offer updated successfully", await service.updateOffer(req.params.id, req.body));
  } catch (error) {
    next(error);
  }
};

export const setOfferStatus = async (req, res, next) => {
  try {
    return send(
      res,
      "Offer status updated successfully",
      await service.setOfferStatus(req.params.id, req.body.status)
    );
  } catch (error) {
    next(error);
  }
};

export const deleteOffer = async (req, res, next) => {
  try {
    return send(res, "Offer deleted successfully", await service.deleteOffer(req.params.id));
  } catch (error) {
    next(error);
  }
};

export const validateCoupon = async (req, res, next) => {
  try {
    return send(
      res,
      "Coupon validated successfully",
      await service.validateCoupon(req.body)
    );
  } catch (error) {
    next(error);
  }
};



export const listGuestOffers = async (req, res, next) => {
  try {
    return send(
      res,
      "Available offers fetched successfully",
      await service.listGuestOffers()
    );
  } catch (error) {
    next(error);
  }
};
