import mongoose from "mongoose";
import { normalizePhone, resolveGuest } from "../guests/guests.service.js";
import {
  createNotification,
  notifyRoles,
} from "../notifications/notifications.service.js";
import Booking from "./bookings.model.js";
import Guest from "../guests/guests.model.js";
import Room from "../rooms/rooms.model.js";
import Bill from "../billing/billing.model.js";
import Payment from "../payments/payment.model.js";
import {
  BOOKING_STATUS,
  BOOKING_SOURCE,
  PAYMENT_STATUS,
  BILL_STATUS,
  CHARGE_CATEGORY,
  ROOM_STATUS,
  ID_PROOF_TYPE,
} from "../../constants/status.js";
import {
  calculateNights,
  calculateBookingPricing,
  calculateAdvance,
  getRoomTaxPercent,
  startOfDay,
  round2,
} from "../../utils/pricing.util.js";
import {
  isRoomAvailable,
  getAvailabilitySummary,
} from "../../utils/availability.util.js";

const PRIVILEGED_ROLES = ["super_admin", "manager"];

const INFO_EDITABLE = [
  BOOKING_STATUS.HOLD,
  BOOKING_STATUS.PENDING,
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.CHECKED_IN,
];
const STAY_EDITABLE = [
  BOOKING_STATUS.HOLD,
  BOOKING_STATUS.PENDING,
  BOOKING_STATUS.CONFIRMED,
];

const HOLD_UNTIL_HOUR = 18;
const SAME_DAY_HOLD_HOURS = 3;
export const HOLD_EXPIRED_REASON = "Hold expire ho gaya";

const BLOCKED_ROOM_STATUSES = Object.values(ROOM_STATUS).filter((s) =>
  /maintenance|out_of_order/.test(s),
);

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const escapeRegex = (text) =>
  String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseDay = (value, label) => {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime()))
    throw fail(`${label} date valid nahi hai`);
  return startOfDay(d);
};

const parseStay = (checkInValue, checkOutValue, { allowPast = false } = {}) => {
  const checkIn = parseDay(checkInValue, "Check-in");
  const checkOut = parseDay(checkOutValue, "Check-out");
  if (!allowPast && checkIn < startOfDay(new Date())) {
    throw fail("Check-in date past mein nahi ho sakti");
  }
  const nights = calculateNights(checkIn, checkOut);
  if (nights < 1) throw fail("Check-out date check-in ke baad honi chahiye");
  return { checkIn, checkOut, nights };
};

const assertCapacity = (roomType, adults, children) => {
  const cap =
    (roomType.capacity?.adults || 0) + (roomType.capacity?.children || 0);
  if (adults < 1) throw fail("Kam se kam 1 adult hona chahiye");
  if (adults + children > cap) {
    throw fail(`Is room type ki capacity ${cap} guests ki hai`);
  }
};

const describeRoomLine = (room, nights) =>
  `Room ${room.roomNumber} - ${room.roomType.name} (${nights} night${nights > 1 ? "s" : ""})`;

export const sanitizeIdProof = (idProof) => {
  if (!idProof) return undefined;
  const proof = {
    type: idProof.type || undefined,
    number: String(idProof.number || "").trim(),
    imageUrl: idProof.imageUrl || "",
    verified: false,
  };
  if (proof.type === ID_PROOF_TYPE.AADHAAR) {
    const digits = proof.number.replace(/\D/g, "");
    proof.number = digits ? `XXXXXXXX${digits.slice(-4)}` : "";
  }
  return proof;
};

const pickGuest = (details = {}) => {
  const out = {};
  [
    "name",
    "phone",
    "email",
    "gender",
    "address",
    "city",
    "state",
    "country",
  ].forEach((key) => {
    if (details[key] !== undefined) out[key] = details[key];
  });
  if (details.idProof) out.idProof = sanitizeIdProof(details.idProof);
  return out;
};

export const pickAdditionalGuests = (list = []) =>
  list.map((g) => ({
    name: g.name,
    age: g.age,
    gender: g.gender,
    relation: g.relation,
    phone: g.phone,
    isChild: Boolean(g.isChild),
    idProof: sanitizeIdProof(g.idProof) || {},
  }));



const ensureGuestLink = async (user) => {
  if (user.guestId) return user.guestId;

  const User = mongoose.model("User");
  const account = await User.findById(user._id).select("name email phone guestId");
  if (!account) throw fail("Account not found", 404);

  if (account.guestId) {
    user.guestId = account.guestId;
    return account.guestId;
  }

  const phone = normalizePhone(account.phone);
  const email = account.email?.toLowerCase();

  const or = [];
  if (phone.length >= 7) or.push({ phone });
  if (email) or.push({ email });

  let guest = or.length ? await Guest.findOne({ $or: or }) : null;

  if (guest) {
    if (guest.user && String(guest.user) !== String(account._id)) {
      throw fail("This guest profile belongs to another account", 409);
    }
    if (!guest.user) {
      guest.user = account._id;
      await guest.save();
    }
  } else {
    if (phone.length < 7) {
      throw fail("Add your phone number to your profile before booking", 400);
    }
    guest = await Guest.create({
      name: account.name,
      email,
      phone,
      user: account._id,
      createdBy: account._id,
    });
  }

  account.guestId = guest._id;
  await account.save({ validateBeforeSave: false });

  user.guestId = guest._id;
  return guest._id;
};

const resolveHoldExpiry = (data, checkIn) => {
  const now = new Date();
  const lastMoment = new Date(checkIn);
  lastMoment.setHours(23, 59, 59, 999);

  let expiry;
  let isDefault = false;

  if (data.holdUntil) {
    expiry = new Date(data.holdUntil);
    if (Number.isNaN(expiry.getTime()))
      throw fail("Hold ka time valid nahi hai");
  } else if (data.holdHours) {
    const hours = Number(data.holdHours);
    if (!(hours > 0)) throw fail("Hold ke ghante valid nahi hain");
    expiry = new Date(now.getTime() + hours * 3600000);
  } else {
    isDefault = true;
    expiry = new Date(checkIn);
    expiry.setHours(HOLD_UNTIL_HOUR, 0, 0, 0);
    if (expiry <= now)
      expiry = new Date(now.getTime() + SAME_DAY_HOLD_HOURS * 3600000);
    if (expiry > lastMoment) expiry = lastMoment;
  }

  if (expiry <= now) throw fail("Hold ka time abhi se aage ka hona chahiye");
  if (!isDefault && expiry > lastMoment)
    throw fail("Hold check-in wale din ke baad tak nahi chal sakta");
  return expiry;
};

export const releaseExpiredHolds = async () => {
  const now = new Date();
  const expired = await Booking.find({
    status: BOOKING_STATUS.HOLD,
    holdExpiresAt: { $lte: now },
  }).select("_id bill");

  if (!expired.length) return 0;

  await Booking.updateMany(
    { _id: { $in: expired.map((b) => b._id) } },
    {
      status: BOOKING_STATUS.CANCELLED,
      cancelledAt: now,
      cancelReason: HOLD_EXPIRED_REASON,
    },
  );
  await Bill.updateMany(
    {
      _id: { $in: expired.map((b) => b.bill).filter(Boolean) },
      status: BILL_STATUS.DRAFT,
    },
    {
      status: BILL_STATUS.VOID,
      voidedAt: now,
      voidReason: HOLD_EXPIRED_REASON,
    },
  );
  return expired.length;
};

export const derivePaymentStatus = (total, paid, refunded) => {
  const net = (paid || 0) - (refunded || 0);
  if (net <= 0)
    return refunded > 0 && paid > 0
      ? PAYMENT_STATUS.REFUNDED
      : PAYMENT_STATUS.UNPAID;
  if (net >= total) return PAYMENT_STATUS.PAID;
  return PAYMENT_STATUS.PARTIAL;
};

export const syncBookingTotals = (booking, bill) => {
  const active = bill.lineItems.filter((i) => !i.isVoided);
  const roomLines = active.filter((i) => i.category === CHARGE_CATEGORY.ROOM);

  booking.roomCharges = round2(roomLines.reduce((sum, i) => sum + i.amount, 0));
  booking.extraChargesAmount = round2(
    Math.max(bill.subtotal - booking.roomCharges, 0),
  );
  booking.discountAmount = bill.discountAmount;
  booking.discountReason = bill.discountReason;
  booking.taxAmount = bill.taxTotal;
  if (roomLines[0]) booking.taxPercent = roomLines[0].taxPercent;
  booking.totalAmount = bill.grandTotal;
  booking.paymentStatus = derivePaymentStatus(
    booking.totalAmount,
    booking.paidAmount,
    booking.refundedAmount,
  );
  return booking;
};

const populateBooking = (query) =>
  query
    .populate("room", "roomNumber floor status")
    .populate("roomType", "name basePrice capacity bedType")
    .populate("bill");

export const searchAvailability = async ({
  checkIn,
  checkOut,
  roomTypeId,
  adults,
  children,
}) => {
  const stay = parseStay(checkIn, checkOut);
  const startsToday =
    stay.checkIn.getTime() === startOfDay(new Date()).getTime();
  const guests = (Number(adults) || 1) + (Number(children) || 0);

  const summary = await getAvailabilitySummary({
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    roomTypeId: roomTypeId || null,
    excludeRoomStatuses: startsToday ? BLOCKED_ROOM_STATUSES : [],
  });

  const options = summary
    .filter((entry) => {
      const cap =
        (entry.roomType.capacity?.adults || 0) +
        (entry.roomType.capacity?.children || 0);
      return guests <= cap;
    })
    .map((entry) => {
      const pricing = calculateBookingPricing({
        pricePerNight: entry.roomType.basePrice,
        nights: stay.nights,
      });
      return {
        roomType: entry.roomType,
        availableCount: entry.availableCount,
        rooms: entry.rooms,
        pricePerNight: entry.roomType.basePrice,
        ...pricing,
        suggestedAdvance: calculateAdvance(pricing.totalAmount),
      };
    });

  return {
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    nights: stay.nights,
    options,
  };
};

export const createBooking = async (data, user, { hold = false } = {}) => {
  const isGuestUser = user.role === "guest";

  if (hold && isGuestUser) {
    throw fail("Hold sirf staff bana sakta hai", 403);
  }

  const canPrice = PRIVILEGED_ROLES.includes(user.role);

  const { checkIn, checkOut, nights } = parseStay(data.checkIn, data.checkOut);

  const room = await Room.findOne({
    _id: data.room,
    isActive: true,
  }).populate("roomType");

  if (!room || !room.roomType) {
    throw fail("Room nahi mila", 404);
  }

  const today = startOfDay(new Date());
  const startsToday = checkIn.getTime() === today.getTime();

  if (startsToday && BLOCKED_ROOM_STATUSES.includes(room.status)) {
    throw fail("Ye room abhi available nahi hai");
  }

  const adults = Number(data.adults) || 1;
  const children = Number(data.children) || 0;

  assertCapacity(room.roomType, adults, children);

  const free = await isRoomAvailable(room._id, checkIn, checkOut);

  if (!free) {
    throw fail("Ye room in dates mein pehle se booked ya hold par hai", 409);
  }

  const holdExpiresAt = hold ? resolveHoldExpiry(data, checkIn) : null;

  const pricePerNight =
    canPrice && data.pricePerNight !== undefined
      ? Number(data.pricePerNight)
      : room.roomType.basePrice;

  if (!Number.isFinite(pricePerNight) || pricePerNight < 0) {
    throw fail("Price valid nahi hai");
  }

  const discountInput = canPrice ? Number(data.discountAmount) || 0 : 0;

  const pricing = calculateBookingPricing({
    pricePerNight,
    nights,
    discountAmount: discountInput,
  });

  const isAdvance = checkIn > today;
  let advanceRequired = 0;

  if (!hold) {
    if (canPrice && data.advanceRequired !== undefined) {
      advanceRequired = Math.min(
        Math.max(Number(data.advanceRequired) || 0, 0),
        pricing.totalAmount,
      );
    } else if (isAdvance) {
      advanceRequired = calculateAdvance(pricing.totalAmount);
    }
  }

  const status = hold
    ? BOOKING_STATUS.HOLD
    : advanceRequired > 0
      ? BOOKING_STATUS.PENDING
      : BOOKING_STATUS.CONFIRMED;

  const source = isGuestUser
    ? BOOKING_SOURCE.ONLINE
    : Object.values(BOOKING_SOURCE).includes(data.source)
      ? data.source
      : BOOKING_SOURCE.WALK_IN;

  
  const guestDetails = pickGuest(data.guestDetails);

  let guestDoc = null;

  if (isGuestUser) {

    const linkedGuestId = await ensureGuestLink(user);

    guestDoc = await Guest.findById(linkedGuestId);

    if (!guestDoc) {
      throw fail("Linked guest profile not found", 404);
    }
    if (!guestDoc.isActive) {
      throw fail("This guest profile is inactive", 400);
    }
    if (guestDoc.isBlacklisted) {
      throw fail("This guest cannot make bookings", 403);
    }

    
    guestDetails.name = guestDoc.name;
    guestDetails.phone = guestDoc.phone;
    guestDetails.email = guestDoc.email || "";

    if (guestDoc.gender) guestDetails.gender = guestDoc.gender;
    if (guestDoc.address) guestDetails.address = guestDoc.address;
    if (guestDoc.city) guestDetails.city = guestDoc.city;
    if (guestDoc.state) guestDetails.state = guestDoc.state;
    if (guestDoc.country) guestDetails.country = guestDoc.country;
  } else {
    
    guestDoc = await resolveGuest({
      guestId: data.guestId,
      details: guestDetails,
      actorId: user._id,
    });

    
    guestDetails.phone = guestDoc.phone;
    if (!guestDetails.name) guestDetails.name = guestDoc.name;
    if (!guestDetails.email && guestDoc.email) guestDetails.email = guestDoc.email;
  }

  const guestId = guestDoc._id;
  const bookingId = new mongoose.Types.ObjectId();

  const bill = await Bill.create({
    booking: bookingId,
    guest: guestId,
    billTo: {
      name: guestDetails.name,
      phone: guestDetails.phone,
      email: guestDetails.email,
      address: guestDetails.address,
      companyName: canPrice ? data.billTo?.companyName || "" : "",
      gstin: canPrice ? data.billTo?.gstin || "" : "",
    },
    lineItems: [
      {
        category: CHARGE_CATEGORY.ROOM,
        description: describeRoomLine(room, nights),
        quantity: nights,
        unitPrice: pricePerNight,
        taxPercent: pricing.taxPercent,
        addedBy: user._id,
      },
    ],
    discountAmount: pricing.discountAmount,
    discountReason: canPrice ? data.discountReason || "" : "",
    createdBy: user._id,
  });

  try {
    const booking = new Booking({
      _id: bookingId,
      guest: guestId,
      guestDetails,
      additionalGuests: pickAdditionalGuests(data.additionalGuests),
      room: room._id,
      roomType: room.roomType._id,
      checkIn,
      checkOut,
      originalCheckOut: checkOut,
      expectedArrivalTime: data.expectedArrivalTime || "",
      nights,
      adults,
      children,
      status,
      source,
      pricePerNight,
      advanceRequired,
      holdExpiresAt,
      holdNote: hold ? data.holdNote || "" : "",
      specialRequests: data.specialRequests || "",
      internalNotes: isGuestUser ? "" : data.internalNotes || "",
      confirmedAt: status === BOOKING_STATUS.CONFIRMED ? new Date() : null,
      bill: bill._id,
      createdBy: user._id,
      totalAmount: bill.grandTotal,
    });

    syncBookingTotals(booking, bill);
    await booking.save();


    try {
      const bookingLink = `/bookings/${booking._id}`;

      const notificationTitle =
        status === BOOKING_STATUS.HOLD
          ? "New Booking Hold"
          : status === BOOKING_STATUS.PENDING
            ? "Booking Pending"
            : "New Booking Confirmed";

      const notificationMessage =
        `Booking for ${guestDetails.name} — ` +
        `${room.roomType.name || "Room"} ` +
        `(${nights} night${nights === 1 ? "" : "s"}).`;

      if (isGuestUser) {
        
        await createNotification({
          recipient: user._id || user.id,
          title:
            status === BOOKING_STATUS.CONFIRMED
              ? "Booking Confirmed"
              : status === BOOKING_STATUS.PENDING
                ? "Booking Submitted"
                : "Booking On Hold",
          message:
            status === BOOKING_STATUS.CONFIRMED
              ? "Your booking has been confirmed successfully."
              : status === BOOKING_STATUS.PENDING
                ? "Your booking has been submitted and is awaiting confirmation."
                : "Your booking is currently on hold.",
          category: "booking",
          link: bookingLink,
          metadata: {
            bookingId: String(booking._id),
            status,
          },
        });
      }

      
      await notifyRoles({
        roles: ["super_admin", "manager", "staff"],
        title: notificationTitle,
        message: notificationMessage,
        category: "booking",
        link: bookingLink,
        metadata: {
          bookingId: String(booking._id),
          status,
          source,
        },
      });
    } catch (notificationError) {
      console.error(
        "Booking notification creation failed:",
        notificationError.message,
      );
    }
  } catch (err) {
    await Bill.deleteOne({ _id: bill._id });
    throw err;
  }

  return getBookingById(bookingId, user);
};

export const createHold = (data, user) =>
  createBooking(data, user, { hold: true });

export const listBookings = async (query, user) => {
  await releaseExpiredHolds();

  const {
    search,
    status,
    source,
    paymentStatus,
    room,
    roomType,
    from,
    to,
    view,
    page = 1,
    limit = 20,
    sort = "-createdAt",
  } = query;

  const filter = {};
  const and = [];

  if (user.role === "guest") {
    filter.guest = await ensureGuestLink(user);
  }

  if (status) filter.status = { $in: String(status).split(",") };
  if (source) filter.source = source;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (room) filter.room = room;
  if (roomType) filter.roomType = roomType;

  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { bookingNumber: rx },
      { "guestDetails.name": rx },
      { "guestDetails.phone": rx },
    ];
  }

  const today = startOfDay(new Date());
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);

  switch (view) {
    case "arrivals":
      and.push({ checkIn: { $gte: today, $lt: tomorrow } });
      filter.status = {
        $in: [
          BOOKING_STATUS.HOLD,
          BOOKING_STATUS.PENDING,
          BOOKING_STATUS.CONFIRMED,
        ],
      };
      break;
    case "departures":
      and.push({ checkOut: { $gte: today, $lt: tomorrow } });
      filter.status = BOOKING_STATUS.CHECKED_IN;
      break;
    case "in_house":
      filter.status = BOOKING_STATUS.CHECKED_IN;
      break;
    case "holds":
      filter.status = BOOKING_STATUS.HOLD;
      break;
    case "upcoming":
      and.push({ checkIn: { $gte: tomorrow } });
      filter.status = {
        $in: [
          BOOKING_STATUS.HOLD,
          BOOKING_STATUS.PENDING,
          BOOKING_STATUS.CONFIRMED,
        ],
      };
      break;
    case "overdue":
      and.push({ checkOut: { $lt: today } });
      filter.status = BOOKING_STATUS.CHECKED_IN;
      break;
    default:
      break;
  }

  if (from) and.push({ checkOut: { $gte: parseDay(from, "From") } });
  if (to) and.push({ checkIn: { $lte: parseDay(to, "To") } });
  if (and.length) filter.$and = and;

  const sortMap = {
    checkIn: { checkIn: 1 },
    "-checkIn": { checkIn: -1 },
    createdAt: { createdAt: 1 },
    "-createdAt": { createdAt: -1 },
  };

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const [items, total] = await Promise.all([
    Booking.find(filter)
      .populate("room", "roomNumber floor")
      .populate("roomType", "name")
      .sort(sortMap[sort] || sortMap["-createdAt"])
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Booking.countDocuments(filter),
  ]);

  return {
    items,
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum) || 1,
  };
};

export const getBookingById = async (id, user) => {
  const booking = await populateBooking(Booking.findById(id)).populate(
    "guest",
    "-password",
  );
  if (!booking) throw fail("Booking nahi mili", 404);

  if (user.role === "guest") {
    const ownGuestId = await ensureGuestLink(user);
    if (String(booking.guest?._id || booking.guest) !== String(ownGuestId)) {
      throw fail("Booking nahi mili", 404);
    }
  }

  const payments = await Payment.find({ booking: booking._id }).sort({
    paidAt: -1,
  });
  return { ...booking.toObject(), payments };
};

export const updateBooking = async (id, data, user) => {
  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (!INFO_EDITABLE.includes(booking.status)) {
    throw fail("Is status ki booking edit nahi ho sakti");
  }

  const canPrice = PRIVILEGED_ROLES.includes(user.role);

  if (data.guestDetails) {
    booking.set("guestDetails", {
      ...booking.toObject().guestDetails,
      ...pickGuest(data.guestDetails),
    });
  }
  if (data.additionalGuests)
    booking.additionalGuests = pickAdditionalGuests(data.additionalGuests);

  ["specialRequests", "internalNotes", "expectedArrivalTime"].forEach((key) => {
    if (data[key] !== undefined) booking[key] = data[key];
  });

  const guestCountChanged =
    data.adults !== undefined || data.children !== undefined;
  if (data.adults !== undefined) booking.adults = Number(data.adults);
  if (data.children !== undefined) booking.children = Number(data.children);

  const stayKeys = [
    "checkIn",
    "checkOut",
    "room",
    "pricePerNight",
    "discountAmount",
    "discountReason",
  ];
  const stayChanged = stayKeys.some((key) => data[key] !== undefined);

  if (stayChanged) {
    if (!STAY_EDITABLE.includes(booking.status)) {
      throw fail(
        "Check-in ke baad dates ya room badalne ke liye extend / room change option use karo",
      );
    }

    let targetRoom = await Room.findById(booking.room).populate("roomType");
    const roomChanged = data.room && String(data.room) !== String(booking.room);
    if (roomChanged) {
      targetRoom = await Room.findOne({
        _id: data.room,
        isActive: true,
      }).populate("roomType");
      if (!targetRoom) throw fail("Naya room nahi mila", 404);
    }

    const { checkIn, checkOut, nights } = parseStay(
      data.checkIn ?? booking.checkIn,
      data.checkOut ?? booking.checkOut,
      { allowPast: data.checkIn === undefined },
    );

    assertCapacity(targetRoom.roomType, booking.adults, booking.children);

    const free = await isRoomAvailable(
      targetRoom._id,
      checkIn,
      checkOut,
      booking._id,
    );
    if (!free)
      throw fail("Ye room in dates mein pehle se booked ya hold par hai", 409);

    let pricePerNight = booking.pricePerNight;
    if (canPrice && data.pricePerNight !== undefined) {
      pricePerNight = Number(data.pricePerNight);
    } else if (
      roomChanged &&
      String(targetRoom.roomType._id) !== String(booking.roomType)
    ) {
      pricePerNight = targetRoom.roomType.basePrice;
    }
    if (Number.isNaN(pricePerNight) || pricePerNight < 0)
      throw fail("Price valid nahi hai");

    const bill = await Bill.findById(booking.bill);
    if (!bill) throw fail("Booking ka bill nahi mila", 404);
    const roomLine = bill.lineItems.find(
      (i) => i.category === CHARGE_CATEGORY.ROOM && !i.isVoided,
    );
    if (!roomLine) throw fail("Bill mein room ki line nahi mili", 404);

    roomLine.description = describeRoomLine(targetRoom, nights);
    roomLine.quantity = nights;
    roomLine.unitPrice = pricePerNight;
    roomLine.taxPercent = getRoomTaxPercent(pricePerNight);

    if (canPrice) {
      if (data.discountAmount !== undefined)
        bill.discountAmount = Math.max(Number(data.discountAmount) || 0, 0);
      if (data.discountReason !== undefined)
        bill.discountReason = data.discountReason;
    }
    await bill.save();

    booking.room = targetRoom._id;
    booking.roomType = targetRoom.roomType._id;
    booking.checkIn = checkIn;
    booking.checkOut = checkOut;
    booking.originalCheckOut = checkOut;
    booking.nights = nights;
    booking.pricePerNight = pricePerNight;
    syncBookingTotals(booking, bill);
  } else if (guestCountChanged) {
    const currentRoom = await Room.findById(booking.room).populate("roomType");
    assertCapacity(currentRoom.roomType, booking.adults, booking.children);
  }

  await booking.save();
  return getBookingById(booking._id, user);
};

export const convertHold = async (id, data = {}, user) => {
  await releaseExpiredHolds();

  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (
    booking.status === BOOKING_STATUS.CANCELLED &&
    booking.cancelReason === HOLD_EXPIRED_REASON
  ) {
    throw fail("Ye hold expire ho chuka hai. Naya booking ya hold banao");
  }
  if (booking.status !== BOOKING_STATUS.HOLD)
    throw fail("Sirf hold ko confirm kiya ja sakta hai");

  const canPrice = PRIVILEGED_ROLES.includes(user.role);
  const today = startOfDay(new Date());

  if (data.guestDetails) {
    booking.set("guestDetails", {
      ...booking.toObject().guestDetails,
      ...pickGuest(data.guestDetails),
    });
  }
  if (data.additionalGuests)
    booking.additionalGuests = pickAdditionalGuests(data.additionalGuests);
  ["specialRequests", "internalNotes", "expectedArrivalTime"].forEach((key) => {
    if (data[key] !== undefined) booking[key] = data[key];
  });

  let advanceRequired =
    startOfDay(booking.checkIn) > today
      ? calculateAdvance(booking.totalAmount)
      : 0;
  if (canPrice && data.advanceRequired !== undefined) {
    advanceRequired = Math.min(
      Math.max(Number(data.advanceRequired) || 0, 0),
      booking.totalAmount,
    );
  }

  booking.advanceRequired = advanceRequired;
  booking.status =
    advanceRequired > 0 ? BOOKING_STATUS.PENDING : BOOKING_STATUS.CONFIRMED;
  booking.confirmedAt =
    booking.status === BOOKING_STATUS.CONFIRMED ? new Date() : null;
  booking.holdExpiresAt = null;
  booking.convertedAt = new Date();
  await booking.save();

  return getBookingById(booking._id, user);
};

export const extendHold = async (id, data = {}, user) => {
  await releaseExpiredHolds();

  const booking = await Booking.findById(id);
  if (!booking) throw fail("Booking nahi mili", 404);
  if (booking.status !== BOOKING_STATUS.HOLD)
    throw fail("Sirf chalu hold ka time badh sakta hai");

  booking.holdExpiresAt = resolveHoldExpiry(data, booking.checkIn);
  if (data.holdNote !== undefined) booking.holdNote = data.holdNote;
  await booking.save();

  return getBookingById(booking._id, user);
};