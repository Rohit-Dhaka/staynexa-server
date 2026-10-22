import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/role.middleware.js";
import * as controller from "./restaurant.controller.js";
import {
  createOrderQr,
  trackOrderByQr,
} from "./restaurant.controller.js";

import {
  validateCreateCategory,
  validateUpdateCategory,
  validateCreateMenuItem,
  validateUpdateMenuItem,
  validateCreateTable,
  validateUpdateTable,
  validateCreateOrder,
  validateUpdateOrderStatus,
  validateCancelOrder,
  validateUpdateSettings,
  validateParamsId,
} from "./restaurant.validator.js";

import {
  handleMenuImageUpload,
  normalizeMenuFormData,
  uploadImagesToCloudinary,
} from "./restaurant.upload.js";

const router = Router();

/* =========================================================
   ROLE GROUPS
========================================================= */

const admins = ["super_admin", "manager"];

const restaurantStaff = [
  "super_admin",
  "manager",
  "staff",
  "restaurant_staff",
];

const orderUsers = [...restaurantStaff, "guest"];

/* =========================================================
   AUTHENTICATION
========================================================= */



router.get(
  "/orders/track",
  controller.trackOrderByQr
);


router.use(protect);

/* =========================================================
   1. RESTAURANT CATEGORIES
========================================================= */

router.get(
  "/categories",
  controller.getCategories
);

router.get(
  "/categories/:id",
  validateParamsId,
  controller.getCategoryById
);

router.post(
  "/categories",
  authorize(...admins),
  validateCreateCategory,
  controller.createCategory
);

router.patch(
  "/categories/:id",
  authorize(...admins),
  validateParamsId,
  validateUpdateCategory,
  controller.updateCategory
);

router.delete(
  "/categories/:id",
  authorize(...admins),
  validateParamsId,
  controller.deleteCategory
);

/* =========================================================
   2. RESTAURANT MENU
========================================================= */

router.get(
  "/menu",
  controller.getMenuItems
);

router.get(
  "/menu/:id",
  validateParamsId,
  controller.getMenuItemById
);

/*
  Create / update menu item with image upload (multipart/form-data).
  Middleware order matters:
  1. handleMenuImageUpload      -> reads files + form fields (multer)
  2. normalizeMenuFormData      -> "true"/"false" -> boolean, JSON strings -> arrays
  3. validate...                -> validates the text fields
  4. uploadImagesToCloudinary   -> uploads only after validation passes
*/
router.post(
  "/menu",
  authorize(...admins),
  handleMenuImageUpload,
  normalizeMenuFormData,
  validateCreateMenuItem,
  uploadImagesToCloudinary,
  controller.createMenuItem
);

router.patch(
  "/menu/:id",
  authorize(...admins),
  validateParamsId,
  handleMenuImageUpload,
  normalizeMenuFormData,
  validateUpdateMenuItem,
  uploadImagesToCloudinary,
  controller.updateMenuItem
);

// Availability toggle sends JSON, so it does not use the upload middleware.
router.patch(
  "/menu/:id/availability",
  authorize(...admins),
  validateParamsId,
  validateUpdateMenuItem,
  controller.updateMenuItemAvailability
);

router.delete(
  "/menu/:id",
  authorize(...admins),
  validateParamsId,
  controller.deleteMenuItem
);

/* =========================================================
   3. RESTAURANT TABLES
========================================================= */

router.get(
  "/tables",
  controller.getTables
);

router.get(
  "/tables/:id",
  validateParamsId,
  controller.getTableById
);

router.post(
  "/tables",
  authorize(...admins),
  validateCreateTable,
  controller.createTable
);

router.patch(
  "/tables/:id",
  authorize(...restaurantStaff),
  validateParamsId,
  validateUpdateTable,
  controller.updateTable
);

router.patch(
  "/tables/:id/status",
  authorize(...restaurantStaff),
  validateParamsId,
  validateUpdateTable,
  controller.updateTableStatus
);

router.delete(
  "/tables/:id",
  authorize(...admins),
  validateParamsId,
  controller.deleteTable
);

/* =========================================================
   4. RESTAURANT ORDERS
========================================================= */

router.get(
  "/orders",
  authorize(...orderUsers),
  controller.getOrders
);

router.get(
  "/orders/:id",
  authorize(...orderUsers),
  validateParamsId,
  controller.getOrderById
);

router.post(
  "/orders",
  authorize(...orderUsers),
  validateCreateOrder,
  controller.createOrder
);

router.patch(
  "/orders/:id/status",
  authorize(...restaurantStaff),
  validateParamsId,
  validateUpdateOrderStatus,
  controller.updateOrderStatus
);

router.post(
  "/orders/:id/cancel",
  authorize(...orderUsers),
  validateParamsId,
  validateCancelOrder,
  controller.cancelOrder
);

/* =========================================================
   5. RESTAURANT SETTINGS
========================================================= */

router.get(
  "/settings",
  controller.getRestaurantSettings
);

router.patch(
  "/settings",
  authorize(...admins),
  validateUpdateSettings,
  controller.updateRestaurantSettings
);
// Generate a QR tracking link for an existing order.
router.post(
  "/orders/:id/qr",
  authorize(...orderUsers),
  validateParamsId,
  controller.createOrderQr
);

// Public tracking endpoint; the signed token authorizes access.


export default router;