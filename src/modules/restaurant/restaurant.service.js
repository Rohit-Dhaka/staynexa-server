

import mongoose from "mongoose";

import { createOrderQrToken, verifyOrderQrToken, } from "../../utils/qrToken.utils.js";

import {
  RestaurantCategory,
  MenuItem,
  RestaurantTable,
  RestaurantOrder,
  RestaurantSettings,
} from "./restaurant.model.js";

import Booking from "../bookings/bookings.model.js";
import Room from "../rooms/rooms.model.js";
import { BOOKING_STATUS } from "../../constants/status.js";

RestaurantCategory.collection
  .dropIndex("slug_1")
  .then(() => console.log("slug_1 index dropped"))
  .catch((err) => console.log("dropIndex:", err.message));

/* =========================================================
   COMMON HELPERS
========================================================= */

const roundMoney = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const isValidId = (id) => mongoose.isValidObjectId(id);

const makeSlug = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const makeOrderNumber = () =>
  `RST-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

const throwError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

const getByIdOrFail = async (Model, id, label) => {
  if (!isValidId(id)) {
    throwError(`Invalid ${label} ID.`);
  }

  const document = await Model.findById(id);

  if (!document) {
    throwError(`${label} not found.`, 404);
  }

  return document;
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const paginate = (query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};

const isAdmin = (user) =>
  ["super_admin", "manager"].includes(user?.role);

const isRestaurantStaff = (user) =>
  [
    "super_admin",
    "manager",
    "staff",
    "restaurant_staff",
  ].includes(user?.role);

const normalizeOptionalPrice = (value) =>
  value === undefined || value === null || value === ""
    ? null
    : Number(value);

const allowedOrderTransitions = {
  placed: ["completed", "cancelled"],
  pending: ["completed", "cancelled"],
  confirmed: ["completed", "cancelled"],
  preparing: ["completed", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};


/* =========================================================
   1. CATEGORY SERVICES
========================================================= */

export const getCategories = async (query = {}, user = {}) => {
  const filter = {};

  if (!isAdmin(user) || query.includeInactive !== "true") {
    filter.isActive = true;
  }

  if (query.search) {
    filter.name = {
      $regex: escapeRegex(query.search),
      $options: "i",
    };
  }

  const { page, limit, skip } = paginate(query);

const [categories, total] = await Promise.all([
  RestaurantCategory.find(filter)
    .sort({ name: 1 })
    .skip(skip)
    .limit(limit),
  RestaurantCategory.countDocuments(filter),
]);

  return {
    categories,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
};

export const getCategoryById = async (id, user = {}) => {
  const category = await getByIdOrFail(
    RestaurantCategory,
    id,
    "Restaurant category"
  );

  if (!category.isActive && !isAdmin(user)) {
    throwError("Restaurant category not found.", 404);
  }

  return category;
};

export const createCategory = async (data, user) => {
  const name = String(data.name || "").trim();

  if (!name) {
    throwError("Category name is required.");
  }

  // Same naam (chhota/bada letter ignore) dobara na ban sake
  const duplicate = await RestaurantCategory.exists({
    name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    isActive: true,
  });

  if (duplicate) {
    throwError("A category with this name already exists.", 409);
  }

  return RestaurantCategory.create({
    name,
    createdBy: user?._id || null,
  });
};

export const updateCategory = async (id, data) => {
  const category = await getByIdOrFail(
    RestaurantCategory,
    id,
    "Restaurant category"
  );

  if (data.name !== undefined) {
    const name = String(data.name).trim();

    if (!name) {
      throwError("Category name cannot be empty.");
    }

    const duplicate = await RestaurantCategory.exists({
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
      isActive: true,
      _id: { $ne: category._id },
    });

    if (duplicate) {
      throwError("A category with this name already exists.", 409);
    }

    category.name = name;
  }

  if (data.isActive !== undefined) {
    category.isActive = Boolean(data.isActive);
  }

  return category.save();
};


export const deleteCategory = async (id) => {
  const category = await getByIdOrFail(
    RestaurantCategory,
    id,
    "Restaurant category"
  );

  const linkedItems = await MenuItem.exists({
    category: category._id,
    isActive: true,
  });

  if (linkedItems) {
    // Preserve categories referenced by menu items.
    category.isActive = false;
    await category.save();

    return {
      category,
      deactivated: true,
      message: "Category deactivated because it has menu items.",
    };
  }

  category.isActive = false;
  await category.save();

  return {
    category,
    deactivated: true,
    message: "Category deactivated successfully.",
  };
};


/* =========================================================
   2. MENU ITEM SERVICES
========================================================= */

export const getMenuItems = async (query = {}, user = {}) => {
  const filter = {};

  if (!isAdmin(user) || query.includeInactive !== "true") {
    filter.isActive = true;
  }

  if (!isAdmin(user) || query.includeUnavailable !== "true") {
    filter.isAvailable = true;
  }

  if (query.category) {
    if (!isValidId(query.category)) {
      throwError("Invalid category ID.");
    }

    filter.category = query.category;
  }

  if (query.itemType) {
    filter.itemType = query.itemType;
  }

  if (query.dietaryType) {
    filter.dietaryType = query.dietaryType;
  }

  if (query.isFeatured !== undefined) {
    filter.isFeatured = query.isFeatured === "true";
  }

  if (query.search) {
    const search = escapeRegex(query.search);

    filter.$or = [
      { title: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } },
    ];
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.price = {};

    if (query.minPrice !== undefined) {
      filter.price.$gte = Number(query.minPrice);
    }

    if (query.maxPrice !== undefined) {
      filter.price.$lte = Number(query.maxPrice);
    }
  }

  const { page, limit, skip } = paginate(query);

  const [items, total] = await Promise.all([
    MenuItem.find(filter)
      .populate("category", "name slug image")
      .sort({ isFeatured: -1, title: 1 })
      .skip(skip)
      .limit(limit),
    MenuItem.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
};

export const getMenuItemById = async (id, user = {}) => {
  const item = await getByIdOrFail(MenuItem, id, "Menu item");

  if ((!item.isActive || !item.isAvailable) && !isAdmin(user)) {
    throwError("Menu item not found or unavailable.", 404);
  }

  await item.populate("category", "name slug image");

  return item;
};

export const createMenuItem = async (data, user) => {
  const category = await RestaurantCategory.findOne({
    _id: data.category,
    isActive: true,
  });

  if (!category) {
    throwError("Select a valid active category.");
  }

  const title = String(data.title || "").trim();
  const price = Number(data.price);
  const discountPrice = normalizeOptionalPrice(data.discountPrice);

  if (!title) {
    throwError("Menu item title is required.");
  }

  if (!Number.isFinite(price) || price < 0) {
    throwError("A valid menu item price is required.");
  }

  if (
    discountPrice !== null &&
    (!Number.isFinite(discountPrice) ||
      discountPrice < 0 ||
      discountPrice > price)
  ) {
    throwError("Discount price must be between zero and the regular price.");
  }

  const slug = makeSlug(data.slug || title);

  return MenuItem.create({
    ...data,
    title,
    slug,
    price: roundMoney(price),
    discountPrice:
      discountPrice === null ? null : roundMoney(discountPrice),
    createdBy: user?._id || null,
  });
};

export const updateMenuItem = async (id, data) => {
  const item = await getByIdOrFail(MenuItem, id, "Menu item");

  if (data.category !== undefined) {
    const category = await RestaurantCategory.findOne({
      _id: data.category,
      isActive: true,
    });

    if (!category) {
      throwError("Select a valid active category.");
    }
  }

  const nextPrice =
    data.price === undefined ? item.price : Number(data.price);

  const nextDiscount =
    data.discountPrice === undefined
      ? item.discountPrice
      : normalizeOptionalPrice(data.discountPrice);

  if (!Number.isFinite(nextPrice) || nextPrice < 0) {
    throwError("A valid menu item price is required.");
  }

  if (
    nextDiscount !== null &&
    (!Number.isFinite(nextDiscount) ||
      nextDiscount < 0 ||
      nextDiscount > nextPrice)
  ) {
    throwError("Discount price cannot exceed the regular price.");
  }

  const allowedFields = [
    "title",
    "description",
    "images",
    "category",
    "itemType",
    "dietaryType",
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

  for (const field of allowedFields) {
    if (data[field] !== undefined) {
      item[field] = data[field];
    }
  }

  if (data.slug !== undefined || data.title !== undefined) {
    const nextTitle =
      data.title === undefined ? item.title : String(data.title).trim();

    if (!nextTitle) {
      throwError("Menu item title cannot be empty.");
    }

    item.title = nextTitle;
    item.slug = makeSlug(data.slug || nextTitle);
  }

  item.price = roundMoney(nextPrice);
  item.discountPrice =
    nextDiscount === null ? null : roundMoney(nextDiscount);

  return item.save();
};

export const deleteMenuItem = async (id) => {
  const item = await getByIdOrFail(MenuItem, id, "Menu item");

  // Keep the record because previous orders may reference it.
  item.isActive = false;
  item.isAvailable = false;

  await item.save();

  return item;
};

export const updateMenuItemAvailability = async (id, isAvailable) => {
  const item = await getByIdOrFail(MenuItem, id, "Menu item");

  item.isAvailable = Boolean(isAvailable);

  return item.save();
};


/* =========================================================
   3. RESTAURANT TABLE SERVICES
========================================================= */

export const getTables = async (query = {}, user = {}) => {
  const filter = {};

  if (!isAdmin(user) || query.includeInactive !== "true") {
    filter.isActive = true;
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (query.section) {
    filter.section = query.section;
  }

  const tables = await RestaurantTable.find(filter).sort({
    section: 1,
    tableNumber: 1,
  });

  return tables;
};

export const getTableById = async (id) =>
  getByIdOrFail(RestaurantTable, id, "Restaurant table");

export const createTable = async (data, user) => {
  const tableNumber = String(data.tableNumber || "").trim();
  const capacity = Number(data.capacity);

  if (!tableNumber) {
    throwError("Table number is required.");
  }

  if (!Number.isInteger(capacity) || capacity < 1) {
    throwError("Table capacity must be a positive integer.");
  }

  if (await RestaurantTable.exists({ tableNumber })) {
    throwError("A table with this number already exists.", 409);
  }

  return RestaurantTable.create({
    ...data,
    tableNumber,
    capacity,
    // Initial table status is controlled by the backend.
    status: "available",
    createdBy: user?._id || null,
  });
};

export const updateTable = async (id, data) => {
  const table = await getByIdOrFail(
    RestaurantTable,
    id,
    "Restaurant table"
  );

  if (data.tableNumber !== undefined) {
    const tableNumber = String(data.tableNumber).trim();

    if (!tableNumber) {
      throwError("Table number cannot be empty.");
    }

    const duplicate = await RestaurantTable.exists({
      tableNumber,
      _id: { $ne: table._id },
    });

    if (duplicate) {
      throwError("A table with this number already exists.", 409);
    }

    table.tableNumber = tableNumber;
  }

  if (data.capacity !== undefined) {
    const capacity = Number(data.capacity);

    if (!Number.isInteger(capacity) || capacity < 1) {
      throwError("Table capacity must be a positive integer.");
    }

    table.capacity = capacity;
  }

  // Table occupancy is changed through order/table workflow.
  // Do not allow arbitrary status changes here.
  for (const field of [
    "name",
    "section",
    "tableType",
    "isActive",
    "notes",
  ]) {
    if (data[field] !== undefined) {
      table[field] = data[field];
    }
  }

  return table.save();
};

export const deleteTable = async (id) => {
  const table = await getByIdOrFail(
    RestaurantTable,
    id,
    "Restaurant table"
  );

  if (table.status === "occupied" || table.status === "reserved") {
    throwError("An occupied or reserved table cannot be deactivated.");
  }

  table.isActive = false;

  return table.save();
};

export const updateTableStatus = async (id, status) => {
  const table = await getByIdOrFail(
    RestaurantTable,
    id,
    "Restaurant table"
  );

  const allowedStatuses = ["available", "cleaning", "maintenance"];

  if (!allowedStatuses.includes(status)) {
    throwError(
      "Only available, cleaning, and maintenance can be set manually."
    );
  }

  table.status = status;

  return table.save();
};


/* =========================================================
   4. RESTAURANT SETTINGS SERVICES
========================================================= */

export const getRestaurantSettings = async () => {
  let settings = await RestaurantSettings.findOne();

  if (!settings) {
    settings = await RestaurantSettings.create({});
  }

  return settings;
};

export const updateRestaurantSettings = async (data, user) => {
  let settings = await RestaurantSettings.findOne();

  if (!settings) {
    settings = new RestaurantSettings();
  }

  const allowedFields = [
    "name",
    "currency",
    "taxPercent",
    "serviceChargePercent",
    "allowTakeaway",
    "allowRoomService",
    "allowDineIn",
    "isOpen",
  ];

  for (const field of allowedFields) {
    if (data[field] !== undefined) {
      settings[field] = data[field];
    }
  }

  settings.updatedBy = user?._id || null;

  return settings.save();
};


/* =========================================================
   5. ORDER QUERY SERVICES
========================================================= */

export const getOrders = async (query = {}, user = {}) => {
  const filter = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (query.orderType) {
    filter.orderType = query.orderType;
  }

  if (query.paymentStatus) {
    filter.paymentStatus = query.paymentStatus;
  }

  if (query.search) {
    const search = escapeRegex(query.search);

    filter.$or = [
      { orderNumber: { $regex: search, $options: "i" } },
      { customerName: { $regex: search, $options: "i" } },
      { customerPhone: { $regex: search, $options: "i" } },
    ];
  }

  if (user?.role === "guest") {
    filter.user = user._id;
  } else if (!isRestaurantStaff(user)) {
    throwError("You are not authorized to view restaurant orders.", 403);
  }

  const { page, limit, skip } = paginate(query);

  const [orders, total] = await Promise.all([
    RestaurantOrder.find(filter)
      .populate("restaurantTable", "tableNumber name capacity section")
      .populate("room")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    RestaurantOrder.countDocuments(filter),
  ]);

  return {
    orders,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
};

export const getOrderById = async (id, user = {}) => {
  const filter = {};

  if (!isValidId(id)) {
    throwError("Invalid restaurant order ID.");
  }

  filter._id = id;

  if (user?.role === "guest") {
    filter.user = user._id;
  } else if (!isRestaurantStaff(user)) {
    throwError("You are not authorized to view restaurant orders.", 403);
  }

  const order = await RestaurantOrder.findOne(filter)
    .populate("restaurantTable", "tableNumber name capacity section")
    .populate("room")
    .populate("booking");

  if (!order) {
    throwError("Restaurant order not found.", 404);
  }

  return order;
};


/* =========================================================
   6. ORDER CREATION HELPERS
========================================================= */

const buildOrderItems = async (requestedItems) => {
  const menuIds = [
    ...new Set(requestedItems.map((item) => String(item.menuItem))),
  ];

  const menuItems = await MenuItem.find({
    _id: { $in: menuIds },
    isActive: true,
    isAvailable: true,
  });

  const menuMap = new Map(
    menuItems.map((item) => [String(item._id), item])
  );

  const orderItems = requestedItems.map((input) => {
    const menu = menuMap.get(String(input.menuItem));

    if (!menu) {
      throwError("One or more menu items are unavailable.");
    }

    const quantity = Number(input.quantity);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throwError("Item quantity must be between 1 and 100.");
    }

    if (menu.trackStock && menu.stockQuantity < quantity) {
      throwError(`${menu.title} does not have enough stock.`);
    }

    const variant = input.variantId
      ? menu.variants.id(input.variantId)
      : null;

    if (input.variantId && (!variant || !variant.isAvailable)) {
      throwError(`The selected variant for ${menu.title} is unavailable.`);
    }

    const unitPrice = roundMoney(
      variant
        ? variant.price
        : menu.discountPrice !== null && menu.discountPrice !== undefined
          ? menu.discountPrice
          : menu.price
    );

    const addons = (input.addons || []).map((requestedAddon) => {
      const addon = menu.addons.id(requestedAddon.addonId);

      if (!addon || !addon.isAvailable) {
        throwError(`An add-on for ${menu.title} is unavailable.`);
      }

      const addonQuantity = Number(requestedAddon.quantity ?? 1);

      if (
        !Number.isInteger(addonQuantity) ||
        addonQuantity < 1 ||
        addonQuantity > 20
      ) {
        throwError("Add-on quantity must be between 1 and 20.");
      }

      return {
        addonId: addon._id,
        name: addon.name,
        price: roundMoney(addon.price),
        quantity: addonQuantity,
      };
    });

    const addonTotal = addons.reduce(
      (sum, addon) => sum + addon.price * addon.quantity,
      0
    );

    return {
      menuItem: menu._id,
      title: menu.title,
      image: menu.images?.[0] || "",
      quantity,
      unitPrice,
      variantId: variant?._id || null,
      variantName: variant?.name || "",
      addons,
      specialInstructions: String(
        input.specialInstructions || ""
      ).trim().slice(0, 500),
      lineTotal: roundMoney((unitPrice + addonTotal) * quantity),
    };
  });

  return { orderItems, menuMap };
};


/* =========================================================
   7. ROOM SERVICE VALIDATION
========================================================= */

/*
  IMPORTANT:
  Connect this function to your existing Booking and Room
  models before enabling room-service ordering.

  Your booking schema must be checked to verify:
  - The booking exists and is active/checked in.
  - The room belongs to that booking.
  - A guest can only order for their own active stay.
  - The room is not checked out or assigned to another stay.

  This function deliberately fails closed until that integration
  is implemented. It does not trust IDs sent by the client.
*/



const validateRoomServiceBooking = async (data, user) => {
  if (!data.room || !data.booking) {
    throwError("An active room booking is required.");
  }

  if (!isValidId(data.room) || !isValidId(data.booking)) {
    throwError("Invalid booking or room ID.");
  }

  const booking = await Booking.findOne({
    _id: data.booking,
    room: data.room,
    status: BOOKING_STATUS.CHECKED_IN,
  });

  if (!booking) {
    throwError(
      "No active checked-in booking exists for the selected room.",
      400,
    );
  }

  const room = await Room.findById(data.room);

  if (!room || room.isActive === false) {
    throwError("The selected room is unavailable.", 404);
  }

  if (user?.role === "guest") {
    const User = mongoose.model("User");

    const account = await User.findById(user._id)
      .select("guestId isActive");

    if (!account || account.isActive === false) {
      throwError("Your account is unavailable.", 403);
    }

    if (
      !account.guestId ||
      String(booking.guest) !== String(account.guestId)
    ) {
      throwError(
        "You can only order for your own active booking.",
        403,
      );
    }
  }

  return { booking, room };
};



/* =========================================================
   8. CREATE RESTAURANT ORDER
========================================================= */

export const createOrder = async (data, user = {}) => {
  if (!isRestaurantStaff(user) && user?.role !== "guest") {
    throwError("You are not authorized to place restaurant orders.", 403);
  }

  const orderType = data.orderType;
  if (user?.role === "guest" && orderType !== "room_service") {
  throwError(
    "Guests can only place room-service orders.",
    403,
  );
}

  if (!["takeaway", "room_service", "dine_in"].includes(orderType)) {
    throwError("A valid order type is required.");
  }

  if (!Array.isArray(data.items) || data.items.length === 0) {
    throwError("Add at least one item to the order.");
  }


let customerName = String(data.customerName || "").trim();
let customerPhone = String(data.customerPhone || "").trim();
let guestId = data.guest || null;

if (user?.role === "guest") {
  const User = mongoose.model("User");
  const account = await User.findById(user._id)
    .select("name phone guestId isActive");

  if (!account || account.isActive === false) {
    throwError("Your account is unavailable.", 403);
  }

  if (!account.guestId) {
    throwError(
      "Your guest profile is not linked to your account.",
      403,
    );
  }

  customerName = String(account.name || "").trim();
  
  guestId = account.guestId;

  if (!customerName) {
    throwError(
      "Your account name is missing. Please update your profile.",
      400,
    );
  }
}


  const settings = await getRestaurantSettings();

  if (!settings.isOpen) {
    throwError("The restaurant is currently closed.");
  }

  if (orderType === "takeaway" && !settings.allowTakeaway) {
    throwError("Takeaway orders are currently unavailable.");
  }

  if (orderType === "room_service" && !settings.allowRoomService) {
    throwError("Room service is currently unavailable.");
  }

  if (orderType === "dine_in" && !settings.allowDineIn) {
    throwError("Dine-in orders are currently unavailable.");
  }

let roomServiceDetails = null;

if (orderType === "room_service") {
  roomServiceDetails = await validateRoomServiceBooking(
    data,
    user
  );
}

  let reservedTable = null;
  const stockDeductions = [];

  try {
    if (orderType === "dine_in") {
      if (!isValidId(data.restaurantTable)) {
        throwError("Select a valid restaurant table.");
      }

      // Atomically claim an available table.
      reservedTable = await RestaurantTable.findOneAndUpdate(
        {
          _id: data.restaurantTable,
          isActive: true,
          status: "available",
        },
        {
          $set: { status: "occupied" },
        },
        { new: true }
      );

      if (!reservedTable) {
        throwError("The selected table is no longer available.", 409);
      }
    }

    const { orderItems, menuMap } = await buildOrderItems(data.items);

    // Reserve stock with conditional updates to prevent overselling.
    for (const item of orderItems) {
      const menu = menuMap.get(String(item.menuItem));

      if (!menu.trackStock) continue;

      const updated = await MenuItem.findOneAndUpdate(
        {
          _id: menu._id,
          isActive: true,
          isAvailable: true,
          trackStock: true,
          stockQuantity: { $gte: item.quantity },
        },
        {
          $inc: { stockQuantity: -item.quantity },
        },
        { new: true }
      );

      if (!updated) {
        throwError(`${menu.title} no longer has enough stock.`, 409);
      }

      stockDeductions.push({
        menuItem: menu._id,
        quantity: item.quantity,
      });
    }

    const subtotal = roundMoney(
      orderItems.reduce((sum, item) => sum + item.lineTotal, 0)
    );

    const taxAmount = roundMoney(
      subtotal * Number(settings.taxPercent || 0) / 100
    );

    const serviceCharge = roundMoney(
      subtotal * Number(settings.serviceChargePercent || 0) / 100
    );

    const totalAmount = roundMoney(
      subtotal + taxAmount + serviceCharge
    );

   const order = await RestaurantOrder.create({
  orderNumber: makeOrderNumber(),
  orderType,

customerType: user.role === "guest" ? "guest" : "walk_in",
user: user._id || null,
guest: roomServiceDetails?.booking.guest || guestId || null,
booking: roomServiceDetails?.booking._id || null,
room: roomServiceDetails?.room._id || null,
customerName:
  roomServiceDetails?.booking.guestDetails?.name || customerName,
customerPhone:
  roomServiceDetails?.booking.guestDetails?.phone || customerPhone,

  items: orderItems,
  subtotal,
  discountAmount: 0,
  taxAmount,
  serviceCharge,
  totalAmount,

  paymentMethod: data.paymentMethod || "unpaid",
  paymentStatus: "unpaid",
  status: "placed",
  notes: String(data.notes || "").trim(),
  createdBy: user._id || null,

  statusHistory: [
    {
      status: "placed",
      changedBy: user._id || null,
      note: "Order placed.",
    },
  ],
});

    return order;
  } catch (error) {
    // Compensate for changes if the order cannot be created.
    for (const deduction of stockDeductions) {
      await MenuItem.updateOne(
        { _id: deduction.menuItem },
        { $inc: { stockQuantity: deduction.quantity } }
      );
    }

    if (reservedTable) {
      await RestaurantTable.updateOne(
        {
          _id: reservedTable._id,
          status: "occupied",
        },
        {
          $set: { status: "available" },
        }
      );
    }

    throw error;
  }
};


/* =========================================================
   9. UPDATE ORDER STATUS
========================================================= */

export const updateOrderStatus = async ( id, status, user, note = "" ) => {
  if (!isRestaurantStaff(user)) {
    throwError("You are not authorized to update order status.", 403);
  }

  if (
    !isValidId(id) ||
    !Object.prototype.hasOwnProperty.call(allowedOrderTransitions, status)
  ) {
    throwError("Invalid order ID or order status.");
  }

  const order = await RestaurantOrder.findById(id);

  if (!order) {
    throwError("Restaurant order not found.", 404);
  }

if (!allowedOrderTransitions[order.status]?.includes(status)) {
  throwError(
    `Cannot change order status from ${order.status} to ${status}.`
  );
}

  // Save the order first; only then update related table state.
  order.status = status;
  order.statusHistory.push({
    status,
    changedBy: user?._id || null,
    changedAt: new Date(),
    note: String(note || "").trim(),
  });

  await order.save();

  if (status === "completed" && order.restaurantTable) {
    await RestaurantTable.updateOne(
      {
        _id: order.restaurantTable,
        status: "occupied",
      },
      {
        $set: { status: "cleaning" },
      }
    );
  }

  if (status === "cancelled" && order.restaurantTable) {
    await RestaurantTable.updateOne(
      {
        _id: order.restaurantTable,
        status: "occupied",
      },
      {
        $set: { status: "available" },
      }
    );
  }

  return order;
};


/* =========================================================
   10. CANCEL ORDER
========================================================= */

export const cancelOrder = async (id, user, reason = "") => {
  if (!isValidId(id)) {
    throwError("Invalid restaurant order ID.");
  }

  const filter = { _id: id };

  if (user?.role === "guest") {
    filter.user = user._id;
  } else if (!isRestaurantStaff(user)) {
    throwError("You are not authorized to cancel this order.", 403);
  }

  const order = await RestaurantOrder.findOne(filter);

  if (!order) {
    throwError("Restaurant order not found.", 404);
  }

if (
  !["placed", "pending", "confirmed", "preparing", "ready"].includes(
    order.status
  )
) {
  throwError("This order can no longer be cancelled.");
}

  order.status = "cancelled";
  order.cancellationReason = String(reason || "").trim();

  order.statusHistory.push({
    status: "cancelled",
    changedBy: user?._id || null,
    changedAt: new Date(),
    note: order.cancellationReason,
  });

  await order.save();

  // Restore stock for cancelled, unprepared orders.
  for (const item of order.items) {
    const menu = await MenuItem.findById(item.menuItem);

    if (menu?.trackStock) {
      await MenuItem.updateOne(
        { _id: menu._id },
        { $inc: { stockQuantity: item.quantity } }
      );
    }
  }

  if (order.restaurantTable) {
    await RestaurantTable.updateOne(
      {
        _id: order.restaurantTable,
        status: "occupied",
      },
      {
        $set: { status: "available" },
      }
    );
  }

  return order;
};


/* =========================================================
   11. RESTAURANT ORDER QR TRACKING
========================================================= */

export const createOrderTrackingLink = async (order, user) => {
  if (!order?._id) {
    throwError("Restaurant order not found.", 404);
  }

  // A guest may receive a tracking link only for their own order.
  if (
    user?.role === "guest" &&
    String(order.user) !== String(user._id)
  ) {
    throwError("You cannot access this order.", 403);
  }

  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throwError("FRONTEND_URL is not configured.", 500);
  }

  const token = createOrderQrToken(String(order._id));

  const trackingUrl = new URL(
    "/guest/orders/track",
    frontendUrl
  );

  trackingUrl.searchParams.set("token", token);

  return {
    orderId: String(order._id),
    orderNumber: order.orderNumber,
    trackingUrl: trackingUrl.toString(),
    expiresIn: "24 hours",
  };
};

export const getOrderTrackingByToken = async (token) => {
  let verified;

  try {
    verified = verifyOrderQrToken(token);
  } catch {
    throwError("Tracking link is invalid or expired.", 401);
  }

  const order = await RestaurantOrder.findById(
    verified.orderId
  ).select(
    "orderNumber orderType status items subtotal taxAmount serviceCharge totalAmount createdAt updatedAt"
  );

  if (!order) {
    throwError("Restaurant order not found.", 404);
  }

  return {
    orderNumber: order.orderNumber,
    orderType: order.orderType,
    status: order.status,
    items: (order.items || []).map((item) => ({
      name: item.title,
      quantity: item.quantity,
    })),
    subtotal: order.subtotal,
    taxAmount: order.taxAmount,
    serviceCharge: order.serviceCharge,
    totalAmount: order.totalAmount,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    trackingExpiresAt: verified.expiresAt,
  };
};