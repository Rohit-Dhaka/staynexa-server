import "dotenv/config";
import mongoose from "mongoose";

import Booking from "../modules/bookings/booking.model.js";
import Guest from "../modules/guests/guest.model.js";

await mongoose.connect(process.env.MONGO_URI);

const bookings = await Booking.find({}).sort({ createdAt: 1 }).lean();
let created = 0;
let linked = 0;
let failed = 0;

for (const booking of bookings) {
  const d = booking.guestDetails || {};
  const phone = String(d.phone || "").trim();
  if (!phone) continue;

  try {
    let guest = await Guest.findOne({ phone });

    if (!guest) {
      guest = await Guest.create({
        name: d.name,
        phone,
        email: d.email || "",
        gender: d.gender || "male",
        address: d.address || "",
        city: d.city || "",
        state: d.state || "",
        country: d.country || "India",
        idProof: {
          type: d.idProof?.type || "",
          number: d.idProof?.number || "",
          imageUrl: d.idProof?.imageUrl || "",
          verified: Boolean(d.idProof?.verified),
        },
      });
      created += 1;
    }

    await Booking.updateOne({ _id: booking._id }, { $set: { guest: guest._id } });
    linked += 1;
  } catch (error) {
    failed += 1;
    console.log(`Skipped ${booking.bookingNumber}: ${error.message}`);
  }
}

console.log({ bookings: bookings.length, created, linked, failed });
await mongoose.disconnect();