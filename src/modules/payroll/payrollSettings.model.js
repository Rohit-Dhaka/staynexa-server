import mongoose from "mongoose";

const payrollSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },

    // Provident fund: sirf on/off aur employee percent
    pf: {
      enabled: { type: Boolean, default: false },
      employeePercent: { type: Number, default: 12, min: 0, max: 100 },
    },

    // Professional tax
    professionalTax: {
      enabled: { type: Boolean, default: false },
      amount: { type: Number, default: 0, min: 0 },
      minGross: { type: Number, default: 0, min: 0 },
    },

    // Overtime
    overtimeMultiplier: { type: Number, default: 1, min: 0 },

    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

payrollSettingsSchema.statics.getSettings = function () {
  return this.findOneAndUpdate(
    { key: "default" },
    { $setOnInsert: { key: "default" } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

const PayrollSettings = mongoose.model("PayrollSettings", payrollSettingsSchema);

export default PayrollSettings;