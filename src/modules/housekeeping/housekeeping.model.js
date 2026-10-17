import mongoose from "mongoose";

const checklistItemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    isCompleted: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true },
);

const housekeepingSchema = new mongoose.Schema(
  {
    taskNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      default: null,
      required: function () {
        return this.taskType !== "public_area_cleaning";
      },
      index: true,
    },

    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    taskType: {
      type: String,
      required: true,
      enum: [
        "room_cleaning",
        "bathroom_cleaning",
        "linen_change",
        "deep_cleaning",
        "maintenance",
        "restocking",
        "laundry",
        "public_area_cleaning",
        "other",
      ],
    },

    area: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
      required: function () {
        return this.taskType === "public_area_cleaning";
      },
    },

    priority: {
      type: String,
      enum: ["low", "normal", "high", "urgent"],
      default: "normal",
      index: true,
    },

    status: {
      type: String,
      enum: [
        "pending",
        "assigned",
        "in_progress",
        "completed",
        "inspected",
        "cancelled",
      ],
      default: "pending",
      index: true,
    },

    scheduledAt: {
      type: Date,
      default: Date.now,
    },

    startedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    inspectedAt: {
      type: Date,
      default: null,
    },

    inspectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    checklist: {
      type: [checklistItemSchema],
      default: [],
    },

    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },

    maintenanceDetails: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    cancellationReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    inspectionNotes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

housekeepingSchema.index({
  status: 1,
  priority: 1,
  scheduledAt: 1,
});

housekeepingSchema.index({
  assignedTo: 1,
  status: 1,
});

// const Housekeeping = mongoose.model("Housekeeping", housekeepingSchema);
const Housekeeping =
  mongoose.models.Housekeeping ||
  mongoose.model("Housekeeping", housekeepingSchema);



export default Housekeeping;
