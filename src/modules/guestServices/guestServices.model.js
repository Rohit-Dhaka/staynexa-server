import mongoose from "mongoose";

export const REQUEST_TYPES = [
  "housekeeping",
  "laundry",
  "food",
  "amenities",
  "maintenance",
  "transport",
  "other",
];
export const REQUEST_PRIORITIES = ["low", "normal", "high", "urgent"];
export const REQUEST_STATUSES = ["pending", "in_progress", "done", "cancelled"];

const guestRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, unique: true, trim: true },

    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: "Guest", default: null },

    type: { type: String, enum: REQUEST_TYPES, default: "other" },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    priority: { type: String, enum: REQUEST_PRIORITIES, default: "normal" },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },

    assignedToName: { type: String, trim: true, default: "", maxlength: 100 },
    charge: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true, default: "", maxlength: 500 },

    completedAt: { type: Date, default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

guestRequestSchema.pre("validate", function () {
  if (!this.requestNumber) {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    this.requestNumber = `GR-${stamp}${rand}`;
  }
});

guestRequestSchema.index({ status: 1, createdAt: -1 });
guestRequestSchema.index({ booking: 1 });

const GuestRequest = mongoose.model("GuestRequest", guestRequestSchema);

export default GuestRequest;