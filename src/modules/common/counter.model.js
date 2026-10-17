import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model("Counter", counterSchema);

export const getNextSequence = async (key) => {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return doc.seq;
};

export const nextInvoiceNumber = async (date = new Date()) => {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 3 ? year : year - 1;
  const label = `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  const seq = await getNextSequence(`invoice-${label}`);
  return `INV-${label}-${String(seq).padStart(4, "0")}`;
};

export default Counter;