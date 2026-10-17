
import mongoose from "mongoose";
import { ROLE_LIST, ROLES } from "../../constants/roles.js";

const addressSchema = new mongoose.Schema(
  {
    line1: {
      type: String,
      trim: true,
      default: "",
    },
    city: {
      type: String,
      trim: true,
      default: "",
    },
    state: {
      type: String,
      trim: true,
      default: "",
    },
    pincode: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const emergencyContactSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      default: "",
    },
    phone: {
      type: String,
      trim: true,
      default: "",
    },
    relation: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const idProofSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      trim: true,
      default: "",
    },
    number: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    // Account Details
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: ROLE_LIST,
      default: ROLES.GUEST,
    },
    guestId: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "Guest",
  default: null,
},

    // Contact Details
    phone: {
      type: String,
      trim: true,
      default: "",
    },

    profileImage: {
      type: String,
      default: "",
    },

    // Staff Work Details
    department: {
      type: String,
      trim: true,
      default: "",
    },

    designation: {
      type: String,
      trim: true,
      default: "",
    },

    joiningDate: {
      type: Date,
      default: null,
    },

    // Personal Details
    gender: {
      type: String,
      trim: true,
      default: "",
    },

    dateOfBirth: {
      type: Date,
      default: null,
    },

    // Address Details
    address: {
      type: addressSchema,
      default: () => ({}),
    },

    // Emergency Contact
    emergencyContact: {
      type: emergencyContactSchema,
      default: () => ({}),
    },

    // Identity Proof
    idProof: {
      type: idProofSchema,
      default: () => ({}),
    },

    // Account Status
    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: true,
  }
);

// Indexes
userSchema.index({ role: 1 });

const User = mongoose.model("User", userSchema);

export default User;



// import mongoose from "mongoose";
// import { ROLE_LIST, ROLES } from "../../constants/roles.js";

// const userSchema = new mongoose.Schema(
//   {
//     name: { type: String, required: true, trim: true },
//     email: {
//       type: String,
//       required: true,
//       unique: true,
//       lowercase: true,
//       trim: true,
//     },
//     password: { type: String, required: true, select: false },
//     phone: { type: String, trim: true },
//     role: { type: String, enum: ROLE_LIST, default: ROLES.GUEST },
//     profileImage: { type: String, default: "" },
//     isActive: { type: Boolean, default: true },
//     createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
//     lastLoginAt: { type: Date, default: null },
//   },
//   { timestamps: true }
// );

// userSchema.index({ role: 1 });

// const User = mongoose.model("User", userSchema);

// export default User;