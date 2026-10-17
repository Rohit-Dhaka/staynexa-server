import { z } from "zod";
import { BOOKING_SOURCE, BOOKING_STATUS } from "../../constants/status.js";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const guestDetailsSchema = z.object({
  name: z.string().trim().min(2, "Guest name is too short").max(100),
  phone: z.string().trim().min(7, "Enter a valid phone number").max(20),
  email: z.string().trim().email("Enter a valid email").or(z.literal("")).optional(),
});

const bookingFields = {
  guest: objectId.nullable(),
  guestDetails: guestDetailsSchema,
  room: objectId,
  checkIn: z.coerce.date(),
  checkOut: z.coerce.date(),
  adults: z.coerce.number().int().min(1, "At least 1 adult is required"),
  children: z.coerce.number().int().min(0),
  source: z.enum(Object.values(BOOKING_SOURCE)),
  specialRequests: z.string().trim().max(500),
};

const datesOrder = {
  check: (data) => !data.checkIn || !data.checkOut || data.checkOut > data.checkIn,
  options: { message: "Check-out must be after check-in", path: ["checkOut"] },
};




export const createBookingSchema = z
  .object({
    guest: bookingFields.guest.optional(),
    guestDetails: bookingFields.guestDetails,
    room: bookingFields.room,

    // Stay dates: both required
    checkIn: bookingFields.checkIn,
    checkOut: bookingFields.checkOut,

    // Guest count
    adults: bookingFields.adults,
    children: bookingFields.children.optional(),

    // Booking details
    source: bookingFields.source.optional(),
    specialRequests: bookingFields.specialRequests.optional(),

    // Payment
    advanceRequired: z.coerce.number().min(0).optional(),

    // Pricing overrides
    pricePerNight: z.coerce.number().positive().optional(),
    discountAmount: z.coerce.number().min(0).optional(),
    discountReason: z.string().trim().max(300).optional(),
  })
  .refine(datesOrder.check, datesOrder.options);


  

// export const createBookingSchema = z
//   .object({
//     guest: bookingFields.guest.optional(),
//     guestDetails: bookingFields.guestDetails,
//     room: bookingFields.room,
//     checkIn: bookingFields.checkIn,
//     checkOut: bookingFields.checkOut.optional(),
//     openEnded: z.boolean().optional(),

//     adults: bookingFields.adults,
//     children: bookingFields.children.optional(),
//     source: bookingFields.source.optional(),
//     specialRequests: bookingFields.specialRequests.optional(),

//     // Payment
//     paidAmount: z.coerce.number().min(0).optional(),
//     advanceRequired: z.coerce.number().min(0).optional(),

//     // Pricing
//     pricePerNight: z.coerce.number().positive().optional(),
//     discountAmount: z.coerce.number().min(0).optional(),
//     discountReason: z.string().trim().max(300).optional(),
//   })
//   .refine(datesOrder.check, datesOrder.options);


export const updateBookingSchema = z
  .object({
    guestDetails: bookingFields.guestDetails.partial(),
    room: bookingFields.room,
    checkIn: bookingFields.checkIn,
    checkOut: bookingFields.checkOut,
    adults: bookingFields.adults,
    children: bookingFields.children,
    source: bookingFields.source,
    specialRequests: bookingFields.specialRequests,
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  })
  .refine(datesOrder.check, datesOrder.options);

export const updateBookingStatusSchema = z.object({
  status: z.enum([
    BOOKING_STATUS.PENDING,
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.NO_SHOW,
  ]),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const addPaymentSchema = z.object({
  amount: z.coerce.number().positive("Amount must be greater than 0"),
});