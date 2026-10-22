
import * as restaurantService from "./restaurant.service.js";

/* =========================================================
   COMMON RESPONSE HANDLER
========================================================= */

const sendSuccess = (res, message, data, statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    statusCode,
    message,
    data,
  });
};

const handleError = (error, next) => next(error);

/* =========================================================
   1. CATEGORY CONTROLLERS
========================================================= */

export const getCategories = async (req, res, next) => {
  try {
    const data = await restaurantService.getCategories(
      req.query,
      req.user
    );
    return sendSuccess(res, "Restaurant categories retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const getCategoryById = async (req, res, next) => {
  try {
    const data = await restaurantService.getCategoryById(
      req.params.id,
      req.user
    );
    return sendSuccess(res, "Restaurant category retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const createCategory = async (req, res, next) => {
  try {
    const data = await restaurantService.createCategory(
      req.body,
      req.user
    );
    return sendSuccess(res, "Restaurant category created successfully.", data, 201);
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateCategory = async (req, res, next) => {
  try {
    const data = await restaurantService.updateCategory(
      req.params.id,
      req.body
    );
    return sendSuccess(res, "Restaurant category updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const deleteCategory = async (req, res, next) => {
  try {
    const data = await restaurantService.deleteCategory(req.params.id);
    return sendSuccess(res, "Restaurant category deactivated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   2. MENU ITEM CONTROLLERS
========================================================= */

export const getMenuItems = async (req, res, next) => {
  try {
    const data = await restaurantService.getMenuItems(
      req.query,
      req.user
    );
    return sendSuccess(res, "Restaurant menu retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const getMenuItemById = async (req, res, next) => {
  try {
    const data = await restaurantService.getMenuItemById(
      req.params.id,
      req.user
    );
    return sendSuccess(res, "Menu item retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const createMenuItem = async (req, res, next) => {
  try {
    const data = await restaurantService.createMenuItem(
      req.body,
      req.user
    );
    return sendSuccess(res, "Menu item created successfully.", data, 201);
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateMenuItem = async (req, res, next) => {
  try {
    const data = await restaurantService.updateMenuItem(
      req.params.id,
      req.body
    );
    return sendSuccess(res, "Menu item updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const deleteMenuItem = async (req, res, next) => {
  try {
    const data = await restaurantService.deleteMenuItem(req.params.id);
    return sendSuccess(res, "Menu item deactivated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateMenuItemAvailability = async (req, res, next) => {
  try {
    const data = await restaurantService.updateMenuItemAvailability(
      req.params.id,
      req.body.isAvailable
    );
    return sendSuccess(res, "Menu item availability updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   3. RESTAURANT TABLE CONTROLLERS
========================================================= */

export const getTables = async (req, res, next) => {
  try {
    const data = await restaurantService.getTables(
      req.query,
      req.user
    );
    return sendSuccess(res, "Restaurant tables retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const getTableById = async (req, res, next) => {
  try {
    const data = await restaurantService.getTableById(req.params.id);
    return sendSuccess(res, "Restaurant table retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const createTable = async (req, res, next) => {
  try {
    const data = await restaurantService.createTable(
      req.body,
      req.user
    );
    return sendSuccess(res, "Restaurant table created successfully.", data, 201);
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateTable = async (req, res, next) => {
  try {
    const data = await restaurantService.updateTable(
      req.params.id,
      req.body
    );
    return sendSuccess(res, "Restaurant table updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const deleteTable = async (req, res, next) => {
  try {
    const data = await restaurantService.deleteTable(req.params.id);
    return sendSuccess(res, "Restaurant table deactivated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateTableStatus = async (req, res, next) => {
  try {
    const data = await restaurantService.updateTableStatus(
      req.params.id,
      req.body.status
    );
    return sendSuccess(res, "Restaurant table status updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   4. RESTAURANT SETTINGS CONTROLLERS
========================================================= */

export const getRestaurantSettings = async (req, res, next) => {
  try {
    const data = await restaurantService.getRestaurantSettings();
    return sendSuccess(res, "Restaurant settings retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateRestaurantSettings = async (req, res, next) => {
  try {
    const data = await restaurantService.updateRestaurantSettings(
      req.body,
      req.user
    );
    return sendSuccess(res, "Restaurant settings updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   5. RESTAURANT ORDER CONTROLLERS
========================================================= */

export const getOrders = async (req, res, next) => {
  try {
    const data = await restaurantService.getOrders(
      req.query,
      req.user
    );
    return sendSuccess(res, "Restaurant orders retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const getOrderById = async (req, res, next) => {
  try {
    const data = await restaurantService.getOrderById(
      req.params.id,
      req.user
    );
    return sendSuccess(res, "Restaurant order retrieved successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

/*
 * Create the order first, then generate a tracking link for that
 * exact order. If tracking generation fails, the order may already
 * exist, so the client should not blindly submit it again.
 */
export const createOrder = async (req, res, next) => {
  try {
    const order = await restaurantService.createOrder(
      req.body,
      req.user
    );

    const tracking = await restaurantService.createOrderTrackingLink(
      order,
      req.user
    );

    return sendSuccess(
      res,
      "Restaurant order placed successfully.",
      {
        order,
        tracking,
      },
      201
    );
  } catch (error) {
    return handleError(error, next);
  }
};

export const updateOrderStatus = async (req, res, next) => {
  try {
    const data = await restaurantService.updateOrderStatus(
      req.params.id,
      req.body.status,
      req.user,
      req.body.note || ""
    );
    return sendSuccess(res, "Restaurant order status updated successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

export const cancelOrder = async (req, res, next) => {
  try {
    const data = await restaurantService.cancelOrder(
      req.params.id,
      req.user,
      req.body.reason || ""
    );
    return sendSuccess(res, "Restaurant order cancelled successfully.", data);
  } catch (error) {
    return handleError(error, next);
  }
};

/* =========================================================
   6. QR ORDER TRACKING
========================================================= */

/*
 * Public tracking is authorized by a signed, expiring token.
 * Add rate limiting to this route in restaurant.routes.js.
 */
export const trackRestaurantOrder = async (req, res, next) => {
  try {
    const token = String(req.query.token || "").trim();

    if (!token) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Tracking token is required.",
        data: null,
      });
    }

    const data = await restaurantService.getOrderTrackingByToken(token);

    return sendSuccess(
      res,
      "Order tracking details retrieved successfully.",
      data
    );
  } catch (error) {
    return handleError(error, next);
  }
};


export const createOrderQr = async (req, res, next) => {
  try {
    const order = await restaurantService.getOrderById(
      req.params.id,
      req.user
    );

    const tracking = await restaurantService.createOrderTrackingLink(
      order,
      req.user
    );

    return sendSuccess(
      res,
      "Order QR tracking link generated successfully.",
      tracking
    );
  } catch (error) {
    return handleError(error, next);
  }
};

export const trackOrderByQr = async (req, res, next) => {
  try {
    const token = String(req.query.token || "").trim();

    if (!token) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Tracking token is required.",
        data: null,
      });
    }

    const tracking = await restaurantService.getOrderTrackingByToken(token);

    return sendSuccess(
      res,
      "Order tracking details retrieved successfully.",
      tracking
    );
  } catch (error) {
    return handleError(error, next);
  }
};