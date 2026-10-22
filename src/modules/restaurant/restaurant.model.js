import mongoose from "mongoose";

/* =========================================================
   1. RESTAURANT CATEGORY MODEL
========================================================= */

const restaurantCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required."],
      trim: true,
      maxlength: 100,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

restaurantCategorySchema.index({ isActive: 1 });


/* =========================================================
   2. MENU ITEM MODEL
========================================================= */

const restaurantVariantSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    isAvailable: {
      type: Boolean,
      default: true,
    },
  },
  { _id: true }
);

const restaurantAddonSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    isAvailable: {
      type: Boolean,
      default: true,
    },
  },
  { _id: true }
);

// Cloudinary image: url dikhane ke liye, publicId delete karne ke liye
const menuImageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
    },

    publicId: {
      type: String,
      default: "",
    },
  },
  { _id: false }
);

const restaurantMenuItemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Item title is required."],
      trim: true,
      maxlength: 150,
    },

    slug: {
      type: String,
      trim: true,
      lowercase: true,
    },

    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },

    images: {
      type: [menuImageSchema],
      default: [],
    },

    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RestaurantCategory",
      required: [true, "Category is required."],
      index: true,
    },

    dietaryType: {
      type: String,
      enum: [
        "vegetarian",
        "non_vegetarian",
        "vegan",
        "egg",
      ],
      default: "vegetarian",
      required: true,
    },

    price: {
      type: Number,
      required: [true, "Item price is required."],
      min: 0,
    },

    discountPrice: {
      type: Number,
      default: null,
      min: 0,
    },

    variants: {
      type: [restaurantVariantSchema],
      default: [],
    },

    addons: {
      type: [restaurantAddonSchema],
      default: [],
    },

    preparationTimeMinutes: {
      type: Number,
      default: 15,
      min: 0,
    },

    spiceLevel: {
      type: String,
      enum: ["none", "mild", "medium", "hot", "very_hot"],
      default: "none",
    },

    allergens: {
      type: [String],
      default: [],
    },

    stockQuantity: {
      type: Number,
      default: null,
      min: 0,
    },

    trackStock: {
      type: Boolean,
      default: false,
    },

    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },

    isFeatured: {
      type: Boolean,
      default: false,
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

restaurantMenuItemSchema.index({
  title: "text",
  description: "text",
});

restaurantMenuItemSchema.index({
  category: 1,
  isActive: 1,
  isAvailable: 1,
});


/* =========================================================
   3. RESTAURANT TABLE MODEL
========================================================= */

const restaurantTableSchema = new mongoose.Schema(
  {
    tableNumber: {
      type: String,
      required: [true, "Table number is required."],
      trim: true,
      maxlength: 30,
    },

    name: {
      type: String,
      trim: true,
      default: "",
      maxlength: 100,
    },

    capacity: {
      type: Number,
      required: [true, "Table capacity is required."],
      min: 1,
    },

    section: {
      type: String,
      trim: true,
      default: "Main Restaurant",
      maxlength: 100,
    },

    tableType: {
      type: String,
      enum: ["indoor", "outdoor", "private", "bar"],
      default: "indoor",
    },

    status: {
      type: String,
      enum: [
        "available",
        "reserved",
        "occupied",
        "cleaning",
        "maintenance",
      ],
      default: "available",
      index: true,
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

restaurantTableSchema.index(
  { tableNumber: 1 },
  { unique: true }
);


/* =========================================================
   4. RESTAURANT ORDER MODEL
========================================================= */

const restaurantOrderAddonSchema = new mongoose.Schema(
  {
    addonId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    name: {
      type: String,
      required: true,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { _id: false }
);

const restaurantOrderItemSchema = new mongoose.Schema(
  {
    menuItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MenuItem",
      required: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    // Sirf image ka URL (string). Order banate waqt menuItem.images[0].url save karo.
    image: {
      type: String,
      default: "",
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
    },

    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },

    variantId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    variantName: {
      type: String,
      default: "",
    },

    addons: {
      type: [restaurantOrderAddonSchema],
      default: [],
    },

    specialInstructions: {
      type: String,
      default: "",
      maxlength: 500,
    },

    lineTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: true }
);

const restaurantOrderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    orderType: {
      type: String,
      enum: ["takeaway", "room_service", "dine_in"],
      required: true,
      index: true,
    },

    customerType: {
      type: String,
      enum: ["guest", "walk_in"],
      default: "guest",
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    guest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Guest",
      default: null,
    },

    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },

    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      default: null,
    },

    restaurantTable: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RestaurantTable",
      default: null,
    },



    items: {
      type: [restaurantOrderItemSchema],
      validate: {
        validator(items) {
          return items.length > 0;
        },
        message: "An order must contain at least one item.",
      },
    },

    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },

    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    taxAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    serviceCharge: {
      type: Number,
      default: 0,
      min: 0,
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    balanceAmount: {
      type: Number,
      default: function () {
        return Math.max(
          0,
          Number(this.totalAmount || 0) -
            Number(this.paidAmount || 0)
        );
      },
      min: 0,
    },


    paymentMethod: {
      type: String,
      enum: [
        "cash",
        "card",
        "upi",
        "online",
        "room_bill",
        "unpaid",
      ],
      default: "unpaid",
    },

    paymentStatus: {
      type: String,
      enum: [
        "unpaid",
        "pending",
        "partial",
        "paid",
        "refunded",
      ],
      default: "unpaid",
      index: true,
    },

    status: {
      type: String,
      enum: [
        "placed",
        "confirmed",
        "preparing",
        "ready",
        "served",
        "delivered",
        "collected",
        "completed",
        "cancelled",
      ],
      default: "placed",
      index: true,
    },

    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },

    cancellationReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    statusHistory: [
      {
        status: {
          type: String,
          required: true,
        },

        changedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          default: null,
        },

        changedAt: {
          type: Date,
          default: Date.now,
        },

        note: {
          type: String,
          default: "",
        },
      },
    ],
  },
  { timestamps: true }
);

restaurantOrderSchema.index({
  createdAt: -1,
  status: 1,
});

restaurantOrderSchema.index({
  restaurantTable: 1,
  status: 1,
});


/* =========================================================
   5. RESTAURANT SETTINGS MODEL
========================================================= */

const restaurantSettingsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: "StayNexa Restaurant",
      trim: true,
      maxlength: 150,
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      minlength: 3,
      maxlength: 3,
    },

    taxPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    serviceChargePercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    allowTakeaway: {
      type: Boolean,
      default: true,
    },

    allowRoomService: {
      type: Boolean,
      default: true,
    },

    allowDineIn: {
      type: Boolean,
      default: true,
    },

    isOpen: {
      type: Boolean,
      default: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);


/* =========================================================
   EXPORT ALL MODELS
========================================================= */

export const RestaurantCategory = mongoose.model(
  "RestaurantCategory",
  restaurantCategorySchema
);

export const MenuItem = mongoose.model(
  "MenuItem",
  restaurantMenuItemSchema
);

export const RestaurantTable = mongoose.model(
  "RestaurantTable",
  restaurantTableSchema
);

export const RestaurantOrder = mongoose.model(
  "RestaurantOrder",
  restaurantOrderSchema
);

export const RestaurantSettings = mongoose.model(
  "RestaurantSettings",
  restaurantSettingsSchema
);