
import mongoose from "mongoose";

/* =========================================================
   COMMON VALIDATION HELPERS
========================================================= */

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const isValidId = (value) =>
  mongoose.isValidObjectId(value);

const isNonEmptyString = (value, maxLength = 500) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= maxLength;

const isOptionalString = (value, maxLength = 500) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.length <= maxLength);

const isNumber = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  value !== "" &&
  value !== null &&
  value !== undefined &&
  Number.isFinite(Number(value)) &&
  Number(value) >= min &&
  Number(value) <= max;

const isBoolean = (value) => typeof value === "boolean";

const isStringArray = (value, maxItems = 30) =>
  Array.isArray(value) &&
  value.length <= maxItems &&
  value.every(
    (item) =>
      typeof item === "string" &&
      item.trim().length > 0 &&
      item.length <= 200
  );

const isOptionalStringArray = (value, maxItems = 30) =>
  value === undefined || isStringArray(value, maxItems);

const isOptionalBoolean = (value) =>
  value === undefined || isBoolean(value);

const isOptionalNumber = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  value === undefined || isNumber(value, min, max);

const isEnum = (value, allowed) => allowed.includes(value);

const isOptionalEnum = (value, allowed) =>
  value === undefined || isEnum(value, allowed);

const isOptionalId = (value) =>
  value === undefined ||
  value === null ||
  value === "" ||
  isValidId(value);

const isOptionalImageUrl = (value) =>
  value === undefined ||
  value === "" ||
  (typeof value === "string" &&
    value.length <= 2048 &&
    (
      value.startsWith("/") ||
      /^https?:\/\/\S+$/i.test(value)
    ));

const isImageArray = (value) =>
  Array.isArray(value) &&
  value.length <= 10 &&
  value.every(isOptionalImageUrl);

const isSlug = (value) =>
  typeof value === "string" &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

const addError = (errors, message) => {
  errors.push(message);
};

const validateBody = (validator) => (req, res, next) => {
  const errors = [];

  if (!isObject(req.body)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Request body must be a valid object.",
      data: null,
    });
  }

  validator(req.body, errors);

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: errors[0],
      errors,
      data: null,
    });
  }

  next();
};

const validateParamsId = (req, res, next) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid resource ID.",
      data: null,
    });
  }

  next();
};


/* =========================================================
   CATEGORY VALIDATORS
========================================================= */

export const validateCreateCategory = validateBody((body, errors) => {
  if (!isNonEmptyString(body.name, 100)) {
    addError(errors, "Category name is required and must not exceed 100 characters.");
  }

  if (body.slug !== undefined && !isSlug(body.slug)) {
    addError(errors, "Category slug must contain lowercase letters, numbers, and hyphens.");
  }

  if (!isOptionalString(body.description, 1000)) {
    addError(errors, "Category description must not exceed 1000 characters.");
  }

  if (!isOptionalImageUrl(body.image)) {
    addError(errors, "Category image must be a valid URL or local path.");
  }

  if (!isOptionalNumber(body.sortOrder, 0, 100000)) {
    addError(errors, "Category sort order must be a non-negative number.");
  }

  if (!isOptionalBoolean(body.isActive)) {
    addError(errors, "Category active status must be true or false.");
  }
});

export const validateUpdateCategory = validateBody((body, errors) => {
  const allowed = [
    "name",
    "slug",
    "description",
    "image",
    "sortOrder",
    "isActive",
  ];

  if (!Object.keys(body).some((key) => allowed.includes(key))) {
    addError(errors, "Provide at least one valid category field to update.");
  }

  if (body.name !== undefined && !isNonEmptyString(body.name, 100)) {
    addError(errors, "Category name must be between 1 and 100 characters.");
  }

  if (body.slug !== undefined && !isSlug(body.slug)) {
    addError(errors, "Category slug is invalid.");
  }

  if (!isOptionalString(body.description, 1000)) {
    addError(errors, "Category description must not exceed 1000 characters.");
  }

  if (!isOptionalImageUrl(body.image)) {
    addError(errors, "Category image must be a valid URL or local path.");
  }

  if (!isOptionalNumber(body.sortOrder, 0, 100000)) {
    addError(errors, "Category sort order must be non-negative.");
  }

  if (!isOptionalBoolean(body.isActive)) {
    addError(errors, "Category active status must be true or false.");
  }
});


/* =========================================================
   MENU ITEM VALIDATORS
========================================================= */

const validateVariant = (variant) =>
  isObject(variant) &&
  isNonEmptyString(variant.name, 80) &&
  isNumber(variant.price) &&
  isOptionalBoolean(variant.isAvailable);

const validateAddon = (addon) =>
  isObject(addon) &&
  isNonEmptyString(addon.name, 100) &&
  isNumber(addon.price) &&
  isOptionalBoolean(addon.isAvailable);

const menuFields = (body, errors, partial = false) => {
  const required = (field, valid, message) => {
    if (!partial || body[field] !== undefined) {
      if (!valid) addError(errors, message);
    }
  };

  required(
    "title",
    isNonEmptyString(body.title, 150),
    "Menu item title is required and must not exceed 150 characters."
  );

  required(
    "category",
    isValidId(body.category),
    "A valid category ID is required."
  );

  required(
    "price",
    isNumber(body.price),
    "Menu item price must be a non-negative number."
  );

  required(
    "price",
    isNumber(body.price),
    "Menu item price must be a non-negative number."
  );

  // itemType abhi form se nahi aa raha, isliye optional rakha hai
  if (
    !isOptionalEnum(body.itemType, ["food", "beverage", "combo", "other"])
  ) {
    addError(errors, "Item type must be food, beverage, combo, or other.");
  }

  required(
    "dietaryType",
    isEnum(body.dietaryType, [
      "vegetarian",
      "non_vegetarian",
      "vegan",
      "egg",
    ]),
    "Select a valid dietary type."
  );

  if (body.slug !== undefined && body.slug !== "" && !isSlug(body.slug)) {
    addError(errors, "Menu item slug is invalid.");
  }

  if (!isOptionalString(body.description, 2000)) {
    addError(errors, "Menu item description must not exceed 2000 characters.");
  }

  if (body.images !== undefined && !isImageArray(body.images)) {
    addError(errors, "Images must contain up to 10 valid image URLs or local paths.");
  }

  if (
    body.discountPrice !== undefined &&
    body.discountPrice !== null &&
    body.discountPrice !== "" &&
    !isNumber(body.discountPrice)
  ) {
    addError(errors, "Discount price must be a non-negative number.");
  }

  if (
    isNumber(body.price) &&
    body.discountPrice !== undefined &&
    body.discountPrice !== null &&
    body.discountPrice !== "" &&
    isNumber(body.discountPrice) &&
    Number(body.discountPrice) > Number(body.price)
  ) {
    addError(errors, "Discount price cannot exceed the regular price.");
  }

  if (body.variants !== undefined) {
    if (
      !Array.isArray(body.variants) ||
      body.variants.length > 30 ||
      !body.variants.every(validateVariant)
    ) {
      addError(errors, "Each variant must have a name, valid price, and optional availability.");
    }
  }

  if (body.addons !== undefined) {
    if (
      !Array.isArray(body.addons) ||
      body.addons.length > 50 ||
      !body.addons.every(validateAddon)
    ) {
      addError(errors, "Each add-on must have a name, valid price, and optional availability.");
    }
  }

  if (
    !isOptionalNumber(body.preparationTimeMinutes, 0, 1440)
  ) {
    addError(errors, "Preparation time must be between 0 and 1440 minutes.");
  }

  if (
    !isOptionalEnum(body.spiceLevel, [
      "none",
      "mild",
      "medium",
      "hot",
      "very_hot",
    ])
  ) {
    addError(errors, "Invalid spice level.");
  }

  if (!isOptionalStringArray(body.allergens, 50)) {
    addError(errors, "Allergens must be a valid list of strings.");
  }

  if (!isOptionalNumber(body.stockQuantity, 0)) {
    addError(errors, "Stock quantity must be non-negative.");
  }

  for (const field of ["trackStock", "isAvailable", "isFeatured", "isActive"]) {
    if (!isOptionalBoolean(body[field])) {
      addError(errors, `${field} must be true or false.`);
    }
  }
};

export const validateCreateMenuItem = validateBody((body, errors) => {
  menuFields(body, errors, false);
});

export const validateUpdateMenuItem = validateBody((body, errors) => {
  const allowed = [
    "title",
    "slug",
    "description",
    "images",
    "category",
    "itemType",
    "dietaryType",
    "price",
    "discountPrice",
    "variants",
    "addons",
    "preparationTimeMinutes",
    "spiceLevel",
    "allergens",
    "stockQuantity",
    "trackStock",
    "isAvailable",
    "isFeatured",
    "isActive",
  ];

  if (!Object.keys(body).some((key) => allowed.includes(key))) {
    addError(errors, "Provide at least one valid menu item field to update.");
    return;
  }

  menuFields(body, errors, true);
});


/* =========================================================
   TABLE VALIDATORS
========================================================= */

const tableFields = (body, errors, partial = false) => {
  const required = (field, valid, message) => {
    if (!partial || body[field] !== undefined) {
      if (!valid) addError(errors, message);
    }
  };

  required(
    "tableNumber",
    isNonEmptyString(body.tableNumber, 30),
    "Table number is required."
  );

  required(
    "capacity",
    isNumber(body.capacity, 1, 1000) &&
      Number.isInteger(Number(body.capacity)),
    "Table capacity must be a positive integer."
  );

  if (!isOptionalString(body.name, 100)) {
    addError(errors, "Table name must not exceed 100 characters.");
  }

  if (!isOptionalString(body.section, 100)) {
    addError(errors, "Table section must not exceed 100 characters.");
  }

  if (!isOptionalString(body.notes, 500)) {
    addError(errors, "Table notes must not exceed 500 characters.");
  }

  if (
    !isOptionalEnum(body.tableType, [
      "indoor",
      "outdoor",
      "private",
      "bar",
    ])
  ) {
    addError(errors, "Invalid table type.");
  }

  if (
    !isOptionalEnum(body.status, [
      "available",
      "reserved",
      "occupied",
      "cleaning",
      "maintenance",
    ])
  ) {
    addError(errors, "Invalid table status.");
  }

  if (!isOptionalBoolean(body.isActive)) {
    addError(errors, "Table active status must be true or false.");
  }
};

export const validateCreateTable = validateBody((body, errors) => {
  tableFields(body, errors, false);
});

export const validateUpdateTable = validateBody((body, errors) => {
  const allowed = [
    "tableNumber",
    "name",
    "capacity",
    "section",
    "tableType",
    "status",
    "isActive",
    "notes",
  ];

  if (!Object.keys(body).some((key) => allowed.includes(key))) {
    addError(errors, "Provide at least one valid table field to update.");
    return;
  }

  tableFields(body, errors, true);
});


/* =========================================================
   ORDER VALIDATORS
========================================================= */

export const validateCreateOrder = validateBody((body, errors) => {
  if (!isEnum(body.orderType, ["takeaway", "room_service", "dine_in"])) {
    addError(errors, "Order type must be takeaway, room_service, or dine_in.");
  }





  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
    addError(errors, "An order must contain between 1 and 100 items.");
  } else {
    body.items.forEach((item, index) => {
      if (!isObject(item)) {
        addError(errors, `Order item ${index + 1} is invalid.`);
        return;
      }

      if (!isValidId(item.menuItem)) {
        addError(errors, `Order item ${index + 1} has an invalid menu item ID.`);
      }

      if (
        !isNumber(item.quantity, 1, 100) ||
        !Number.isInteger(Number(item.quantity))
      ) {
        addError(errors, `Order item ${index + 1} quantity must be an integer between 1 and 100.`);
      }

      if (!isOptionalId(item.variantId)) {
        addError(errors, `Order item ${index + 1} has an invalid variant ID.`);
      }

      if (item.addons !== undefined) {
        if (!Array.isArray(item.addons) || item.addons.length > 50) {
          addError(errors, `Order item ${index + 1} has an invalid add-ons list.`);
        } else {
          item.addons.forEach((addon, addonIndex) => {
            if (!isObject(addon) || !isValidId(addon.addonId)) {
              addError(errors, `Order item ${index + 1}, add-on ${addonIndex + 1} is invalid.`);
              return;
            }

            if (
              addon.quantity !== undefined &&
              (!isNumber(addon.quantity, 1, 20) ||
                !Number.isInteger(Number(addon.quantity)))
            ) {
              addError(errors, "Add-on quantity must be an integer between 1 and 20.");
            }
          });
        }
      }

      if (!isOptionalString(item.specialInstructions, 500)) {
        addError(errors, "Special instructions must not exceed 500 characters.");
      }
    });
  }

  if (body.orderType === "dine_in" && !isValidId(body.restaurantTable)) {
    addError(errors, "A valid restaurant table is required for dine-in.");
  }

  if (body.orderType === "room_service") {
    if (!isValidId(body.room)) {
      addError(errors, "A valid room is required for room service.");
    }

    if (!isValidId(body.booking)) {
      addError(errors, "A valid booking is required for room service.");
    }
  }

  if (!isOptionalString(body.notes, 1000)) {
    addError(errors, "Order notes must not exceed 1000 characters.");
  }

  if (
    !isOptionalEnum(body.paymentMethod, [
      "cash",
      "card",
      "upi",
      "online",
      "room_bill",
      "unpaid",
    ])
  ) {
    addError(errors, "Invalid payment method.");
  }

  // Totals, prices, user IDs, payment status, and order status
  // must be calculated or assigned by the backend.
});

export const validateUpdateOrderStatus = validateBody((body, errors) => {
  if (
    !isEnum(body.status, [
      "confirmed",
      "preparing",
      "ready",
      "served",
      "delivered",
      "collected",
      "completed",
      "cancelled",
    ])
  ) {
    addError(errors, "Provide a valid order status.");
  }

  if (!isOptionalString(body.note, 500)) {
    addError(errors, "Status note must not exceed 500 characters.");
  }
});

export const validateCancelOrder = validateBody((body, errors) => {
  if (!isOptionalString(body.reason, 500)) {
    addError(errors, "Cancellation reason must not exceed 500 characters.");
  }
});


/* =========================================================
   RESTAURANT SETTINGS VALIDATOR
========================================================= */

export const validateUpdateSettings = validateBody((body, errors) => {
  const allowed = [
    "name",
    "currency",
    "taxPercent",
    "serviceChargePercent",
    "allowTakeaway",
    "allowRoomService",
    "allowDineIn",
    "isOpen",
  ];

  if (!Object.keys(body).some((key) => allowed.includes(key))) {
    addError(errors, "Provide at least one valid restaurant setting.");
  }

  if (body.name !== undefined && !isNonEmptyString(body.name, 150)) {
    addError(errors, "Restaurant name is required and must not exceed 150 characters.");
  }

  if (
    body.currency !== undefined &&
    (typeof body.currency !== "string" ||
      !/^[A-Za-z]{3}$/.test(body.currency))
  ) {
    addError(errors, "Currency must be a valid three-letter currency code.");
  }

  if (!isOptionalNumber(body.taxPercent, 0, 100)) {
    addError(errors, "Tax percentage must be between 0 and 100.");
  }

  if (!isOptionalNumber(body.serviceChargePercent, 0, 100)) {
    addError(errors, "Service charge percentage must be between 0 and 100.");
  }

  for (const field of [
    "allowTakeaway",
    "allowRoomService",
    "allowDineIn",
    "isOpen",
  ]) {
    if (!isOptionalBoolean(body[field])) {
      addError(errors, `${field} must be true or false.`);
    }
  }
});


/* =========================================================
   EXPORT COMMON ID VALIDATOR
========================================================= */

export { validateParamsId };
