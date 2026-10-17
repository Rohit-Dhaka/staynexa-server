import Hall from "./hall.model.js";
import CateringPackage from "./catering.model.js";
import HallBooking from "./hallBooking.model.js";
import { ROLES } from "../../constants/roles.js";
import { toDayKey, fromDayKey } from "../../utils/dayKey.js";
import {
  BANQUET_STATUS,
  BANQUET_DEFAULTS,
  EVENT_TYPES,
  SETUP_STYLES,
  PRICING_TYPES,
  MEAL_TYPES,
  FOOD_TYPES,
  PAYMENT_TYPES,
  PAYMENT_METHODS,
} from "./banquet.constants.js";
import {
  fail,
  toMinutes,
  requireDayKey,
  requireText,
  optionalText,
  toNumber,
  cleanList,
  GSTIN_REGEX,
} from "./banquet.validator.js";

const MANAGER_ROLES = [ROLES.SUPER_ADMIN, ROLES.MANAGER];
const ACTIVE_STATUSES = [BANQUET_STATUS.TENTATIVE, BANQUET_STATUS.CONFIRMED];
const HOLD_EXPIRED_REASON = "Hold expired";

const isManager = (user) => MANAGER_ROLES.includes(user?.role);

const requireManager = (user, message) => {
  if (!isManager(user)) throw fail(message, 403);
};

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const pad = (n) => String(n).padStart(2, "0");
const escapeRegex = (text) =>
  String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const blockingFilter = (now = new Date()) => ({
  $or: [
    { status: { $in: [BANQUET_STATUS.CONFIRMED, BANQUET_STATUS.COMPLETED] } },
    {
      status: BANQUET_STATUS.TENTATIVE,
      $or: [{ holdExpiresAt: { $gt: now } }, { paidAmount: { $gt: 0 } }],
    },
  ],
});

export const releaseExpiredHolds = async () => {
  const now = new Date();
  const result = await HallBooking.updateMany(
    {
      status: BANQUET_STATUS.TENTATIVE,
      holdExpiresAt: { $lte: now },
      paidAmount: { $lte: 0 },
    },
    {
      status: BANQUET_STATUS.CANCELLED,
      cancelledAt: now,
      cancelReason: HOLD_EXPIRED_REASON,
    },
  );
  return result.modifiedCount || 0;
};

const populateBooking = (query) =>
  query
    .populate("hall", "name code capacityMax floor")
    .populate("createdBy", "name")
    .populate("payments.receivedBy", "name");

const parseSchedule = ({ eventDate, startTime, endTime }) => {
  const dateKey = requireDayKey(eventDate, "Event date");
  const startMin = toMinutes(startTime);
  const endMin = toMinutes(endTime);
  if (endMin <= startMin)
    throw fail(
      "End time must be after the start time (events cannot run past midnight)",
    );
  if (endMin - startMin < 30)
    throw fail("An event must be at least 30 minutes long");
  return {
    dateKey,
    startMin,
    endMin,
    durationHours: round2((endMin - startMin) / 60),
  };
};

const computeHallCharge = (pricingType, rate, durationHours) =>
  pricingType === "per_hour" ? round2(rate * durationHours) : round2(rate);

const findConflicts = async ({
  hall,
  dateKey,
  startMin,
  endMin,
  excludeId,
}) => {
  const filter = { hall: hall._id, dateKey, ...blockingFilter() };
  if (excludeId) filter._id = { $ne: excludeId };

  const rows = await HallBooking.find(filter)
    .select("bookingNumber startTime endTime status customer.name eventName")
    .lean();

  const buffer = hall.bufferMinutes || 0;
  return rows.filter(
    (b) =>
      startMin < toMinutes(b.endTime) + buffer &&
      endMin + buffer > toMinutes(b.startTime),
  );
};

const conflictMessage = (hall, conflicts) =>
  `${hall.name} is already booked on that date: ${conflicts
    .map((c) => `${c.startTime}-${c.endTime} (${c.bookingNumber})`)
    .join(
      ", ",
    )}. A ${hall.bufferMinutes || 0}-minute buffer applies between events.`;

const hallFields = (data, current = {}) => {
  const given = Object.fromEntries(
    Object.entries(data || {}).filter(([, v]) => v !== undefined),
  );
  const merged = { ...current, ...given };

  const capacityMax = toNumber(merged.capacityMax, "Maximum capacity", {
    min: 1,
    integer: true,
    max: 100000,
  });
  const capacityMin = toNumber(merged.capacityMin ?? 0, "Minimum capacity", {
    min: 0,
    integer: true,
    max: capacityMax,
  });
  if (!PRICING_TYPES.includes(merged.pricingType))
    throw fail("Select a valid pricing type");

  return {
    name: requireText(merged.name, "Hall name", 100),
    code: optionalText(merged.code, 20).toUpperCase(),
    description: optionalText(merged.description, 500),
    floor: toNumber(merged.floor ?? 0, "Floor", {
      min: -5,
      max: 100,
      integer: true,
    }),
    areaSqFt: toNumber(merged.areaSqFt ?? 0, "Area", { min: 0 }),
    capacityMin,
    capacityMax,
    pricingType: merged.pricingType,
    rate: toNumber(merged.rate, "Rate", { min: 0 }),
    bufferMinutes: toNumber(merged.bufferMinutes ?? 60, "Buffer minutes", {
      min: 0,
      max: 600,
      integer: true,
    }),
    amenities: cleanList(merged.amenities),
    setupStyles: cleanList(merged.setupStyles).filter((s) =>
      SETUP_STYLES.includes(s),
    ),
    isActive: merged.isActive === undefined ? true : Boolean(merged.isActive),
  };
};

export const listHalls = async ({ active } = {}) => {
  const filter = {};
  if (String(active) === "true") filter.isActive = true;
  return Hall.find(filter).sort({ name: 1 });
};

export const createHall = async (data, user) => {
  requireManager(user, "Only a manager or admin can add halls");
  return Hall.create(hallFields(data));
};

export const updateHall = async (id, data, user) => {
  requireManager(user, "Only a manager or admin can edit halls");
  const hall = await Hall.findById(id);
  if (!hall) throw fail("Hall not found", 404);

  if (data?.isActive === false && hall.isActive) {
    const upcoming = await HallBooking.countDocuments({
      hall: hall._id,
      dateKey: { $gte: toDayKey() },
      status: { $in: ACTIVE_STATUSES },
    });
    if (upcoming > 0)
      throw fail(
        "This hall has upcoming bookings, so it cannot be deactivated",
      );
  }

  hall.set(hallFields(data, hall.toObject()));
  await hall.save();
  return hall;
};

export const deleteHall = async (id, user) => {
  requireManager(user, "Only a manager or admin can remove halls");
  const hall = await Hall.findById(id);
  if (!hall) throw fail("Hall not found", 404);

  const upcoming = await HallBooking.countDocuments({
    hall: hall._id,
    dateKey: { $gte: toDayKey() },
    status: { $in: ACTIVE_STATUSES },
  });
  if (upcoming > 0)
    throw fail("This hall has upcoming bookings, so it cannot be removed");

  hall.isActive = false;
  await hall.save();
  return hall;
};

const cateringFields = (data, current = {}) => {
  const given = Object.fromEntries(
    Object.entries(data || {}).filter(([, v]) => v !== undefined),
  );
  const merged = { ...current, ...given };

  if (!MEAL_TYPES.includes(merged.mealType))
    throw fail("Select a valid meal type");
  if (!FOOD_TYPES.includes(merged.foodType))
    throw fail("Select a valid food type");

  return {
    name: requireText(merged.name, "Package name", 100),
    description: optionalText(merged.description, 500),
    mealType: merged.mealType,
    foodType: merged.foodType,
    pricePerPlate: toNumber(merged.pricePerPlate, "Price per plate", {
      min: 0,
    }),
    minGuests: toNumber(merged.minGuests ?? 1, "Minimum guests", {
      min: 1,
      integer: true,
      max: 100000,
    }),
    items: cleanList(merged.items, 100, 150),
    isActive: merged.isActive === undefined ? true : Boolean(merged.isActive),
  };
};

export const listCatering = async ({ mealType, active } = {}) => {
  const filter = {};
  if (mealType) filter.mealType = mealType;
  if (String(active) === "true") filter.isActive = true;
  return CateringPackage.find(filter).sort({ mealType: 1, name: 1 });
};

export const createCatering = async (data, user) => {
  requireManager(user, "Only a manager or admin can add catering packages");
  return CateringPackage.create(cateringFields(data));
};

export const updateCatering = async (id, data, user) => {
  requireManager(user, "Only a manager or admin can edit catering packages");
  const pkg = await CateringPackage.findById(id);
  if (!pkg) throw fail("Catering package not found", 404);
  pkg.set(cateringFields(data, pkg.toObject()));
  await pkg.save();
  return pkg;
};

export const deleteCatering = async (id, user) => {
  requireManager(user, "Only a manager or admin can remove catering packages");
  const pkg = await CateringPackage.findById(id);
  if (!pkg) throw fail("Catering package not found", 404);
  pkg.isActive = false;
  await pkg.save();
  return pkg;
};

const buildCustomer = (c = {}) => {
  const phone = String(c.phone || "").replace(/[\s-]/g, "");
  if (!/^\+?\d{10,15}$/.test(phone))
    throw fail("Enter a valid customer phone number (10 to 15 digits)");

  const email = String(c.email || "")
    .trim()
    .toLowerCase();
  if (email && !/^\S+@\S+\.\S+$/.test(email))
    throw fail("Enter a valid email address");

  const gstin = String(c.gstin || "")
    .trim()
    .toUpperCase();
  if (gstin && !GSTIN_REGEX.test(gstin)) throw fail("Enter a valid GSTIN");

  return {
    name: requireText(c.name, "Customer name", 100),
    phone,
    email,
    companyName: optionalText(c.companyName, 150),
    address: optionalText(c.address, 300),
    gstin,
  };
};

const buildCateringLines = async (list = []) => {
  if (!Array.isArray(list)) throw fail("Catering must be a list");
  if (list.length === 0) return [];

  const packages = await CateringPackage.find({
    _id: { $in: list.map((l) => l.packageId) },
    isActive: true,
  });
  const byId = new Map(packages.map((p) => [String(p._id), p]));

  return list.map((line) => {
    const pkg = byId.get(String(line.packageId));
    if (!pkg)
      throw fail(
        "A selected catering package was not found or is inactive",
        404,
      );

    const plates = toNumber(line.plates, "Plates", {
      min: 1,
      integer: true,
      max: 100000,
    });
    if (plates < pkg.minGuests)
      throw fail(`${pkg.name} needs at least ${pkg.minGuests} plates`);

    return {
      package: pkg._id,
      name: pkg.name,
      mealType: pkg.mealType,
      foodType: pkg.foodType,
      pricePerPlate: pkg.pricePerPlate,
      plates,
    };
  });
};

const buildExtras = (list = []) => {
  if (!Array.isArray(list)) throw fail("Extras must be a list");
  return list.map((extra) => ({
    description: requireText(
      extra.description,
      "Extra service description",
      150,
    ),
    quantity: toNumber(extra.quantity ?? 1, "Quantity", {
      min: 1,
      max: 100000,
    }),
    unitPrice: toNumber(extra.unitPrice, "Unit price", { min: 0 }),
  }));
};

const buildPayment = (data, user, forcedType) => {
  const type = forcedType || data.type;
  if (!PAYMENT_TYPES.includes(type)) throw fail("Select a valid payment type");
  if (!PAYMENT_METHODS.includes(data.method))
    throw fail("Select a valid payment method");

  return {
    type,
    method: data.method,
    amount: toNumber(data.amount, "Amount", { min: 1 }),
    reference: optionalText(data.reference, 100),
    note: optionalText(data.note, 300),
    paidAt: new Date(),
    receivedBy: user._id,
  };
};

const netPaid = (booking) =>
  round2(booking.paidAmount - booking.refundedAmount);

const autoConfirm = (booking) => {
  if (
    booking.status === BANQUET_STATUS.TENTATIVE &&
    booking.advanceRequired > 0 &&
    netPaid(booking) >= booking.advanceRequired
  ) {
    booking.status = BANQUET_STATUS.CONFIRMED;
    booking.confirmedAt = new Date();
    booking.holdExpiresAt = null;
  }
};

const computeHoldExpiry = (holdHours, dateKey) => {
  const now = new Date();
  const hours =
    holdHours !== undefined && holdHours !== ""
      ? toNumber(holdHours, "Hold hours", { min: 1, max: 168 })
      : BANQUET_DEFAULTS.holdHours;

  let expiry = new Date(now.getTime() + hours * 3600000);
  const lastMoment = fromDayKey(dateKey);
  lastMoment.setHours(23, 59, 59, 999);
  if (expiry > lastMoment) expiry = lastMoment;
  return expiry;
};

export const checkAvailability = async ({
  date,
  startTime,
  endTime,
  guests,
  excludeId,
} = {}) => {
  await releaseExpiredHolds();

  const schedule = parseSchedule({ eventDate: date, startTime, endTime });
  const guestCount = guests
    ? toNumber(guests, "Guests", { min: 1, integer: true })
    : 0;

  const halls = await Hall.find({ isActive: true }).sort({ name: 1 });

  const results = await Promise.all(
    halls.map(async (hall) => {
      const conflicts = await findConflicts({
        hall,
        dateKey: schedule.dateKey,
        startMin: schedule.startMin,
        endMin: schedule.endMin,
        excludeId: excludeId || undefined,
      });

      let reason = "";
      if (guestCount && guestCount > hall.capacityMax)
        reason = `Capacity is ${hall.capacityMax} guests`;
      else if (conflicts.length)
        reason = "Already booked for an overlapping time";

      return {
        hall,
        available: !reason,
        reason,
        conflicts: conflicts.map((c) => ({
          bookingNumber: c.bookingNumber,
          startTime: c.startTime,
          endTime: c.endTime,
          status: c.status,
        })),
        estimatedHallCharge: computeHallCharge(
          hall.pricingType,
          hall.rate,
          schedule.durationHours,
        ),
      };
    }),
  );

  return {
    date: schedule.dateKey,
    startTime,
    endTime,
    durationHours: schedule.durationHours,
    halls: results,
  };
};

export const createBooking = async (data = {}, user) => {
  await releaseExpiredHolds();
  const manager = isManager(user);

  const customer = isManager(user)
    ? buildCustomer(data.customer)
    : buildCustomer({
        name: user.name,
        email: user.email,
        phone: user.phone,
      });
  if (!EVENT_TYPES.includes(data.eventType))
    throw fail("Select a valid event type");
  if (data.setupStyle && !SETUP_STYLES.includes(data.setupStyle))
    throw fail("Select a valid setup style");

  const expectedGuests = toNumber(data.expectedGuests, "Expected guests", {
    min: 1,
    integer: true,
    max: 100000,
  });
  const schedule = parseSchedule(data);
  if (schedule.dateKey < toDayKey())
    throw fail("The event date cannot be in the past");

  const hall = await Hall.findOne({ _id: data.hall, isActive: true });
  if (!hall) throw fail("Hall not found", 404);
  if (expectedGuests > hall.capacityMax) {
    throw fail(`${hall.name} can hold at most ${hall.capacityMax} guests`);
  }

  const conflicts = await findConflicts({
    hall,
    dateKey: schedule.dateKey,
    startMin: schedule.startMin,
    endMin: schedule.endMin,
  });
  if (conflicts.length) throw fail(conflictMessage(hall, conflicts), 409);

  const catering = await buildCateringLines(data.catering);
  const extras = buildExtras(data.extras);

  const hallCharge =
    manager && data.hallCharge !== undefined && data.hallCharge !== ""
      ? toNumber(data.hallCharge, "Hall charge", { min: 0 })
      : computeHallCharge(hall.pricingType, hall.rate, schedule.durationHours);

  const booking = new HallBooking({
    customer,
    eventType: data.eventType,
    eventName: optionalText(data.eventName, 150),
    hall: hall._id,
    hallRate: hall.rate,
    hallPricingType: hall.pricingType,
    eventDate: fromDayKey(schedule.dateKey),
    dateKey: schedule.dateKey,
    startTime: data.startTime,
    endTime: data.endTime,
    durationHours: schedule.durationHours,
    expectedGuests,
    setupStyle: data.setupStyle || "banquet",
    catering,
    extras,
    hallCharge,
    discountAmount: manager
      ? toNumber(data.discountAmount || 0, "Discount", { min: 0 })
      : 0,
    discountReason: manager ? optionalText(data.discountReason, 200) : "",
    taxPercent:
      manager && data.taxPercent !== undefined && data.taxPercent !== ""
        ? toNumber(data.taxPercent, "Tax percent", { min: 0, max: 100 })
        : BANQUET_DEFAULTS.taxPercent,
    specialRequests: optionalText(data.specialRequests, 1000),
    internalNotes: isManager(user)
      ? optionalText(data.internalNotes, 1000)
      : "",
    createdBy: user._id,
  });

  booking.recalculate();

  booking.advanceRequired =
    manager && data.advanceRequired !== undefined && data.advanceRequired !== ""
      ? Math.min(
          toNumber(data.advanceRequired, "Advance required", { min: 0 }),
          booking.totalAmount,
        )
      : Math.round(
          (booking.totalAmount * BANQUET_DEFAULTS.advancePercent) / 100,
        );

  if (manager && data.confirmNow === true) {
    booking.status = BANQUET_STATUS.CONFIRMED;
    booking.confirmedAt = new Date();
  } else {
    booking.status = BANQUET_STATUS.TENTATIVE;
    booking.holdExpiresAt = computeHoldExpiry(data.holdHours, schedule.dateKey);
  }

  if (!manager && data.advancePayment) {
    throw fail(
      "Advance payment must be processed through the authorized payment process",
      403,
    );
  }

  if (data.advancePayment && Number(data.advancePayment.amount) > 0) {
    const payment = buildPayment(data.advancePayment, user, "advance");
    if (payment.amount > booking.totalAmount)
      throw fail("The advance cannot be more than the total amount");
    booking.payments.push(payment);
    booking.recalculate();
    autoConfirm(booking);
  }

  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const listBookings = async (query = {}, user) => {
  await releaseExpiredHolds();

  const {
    search,
    status,
    hall,
    eventType,
    paymentStatus,
    from,
    to,
    view,
    page = 1,
    limit = 15,
  } = query;

  const filter = {};
  if (user?.role === ROLES.GUEST) {
    filter.createdBy = user._id;
  }
  const and = [];
  const today = toDayKey();

  if (status) filter.status = { $in: String(status).split(",") };
  if (hall) filter.hall = hall;
  if (eventType) filter.eventType = eventType;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (from) and.push({ dateKey: { $gte: requireDayKey(from, "From date") } });
  if (to) and.push({ dateKey: { $lte: requireDayKey(to, "To date") } });

  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    and.push({
      $or: [
        { bookingNumber: rx },
        { "customer.name": rx },
        { "customer.phone": rx },
        { eventName: rx },
      ],
    });
  }

  let sort = { dateKey: -1, startTime: -1 };
  if (view === "today") {
    filter.dateKey = today;
    filter.status = { $in: ACTIVE_STATUSES.concat(BANQUET_STATUS.COMPLETED) };
    sort = { startTime: 1 };
  } else if (view === "upcoming") {
    and.push({ dateKey: { $gte: today } });
    filter.status = { $in: ACTIVE_STATUSES };
    sort = { dateKey: 1, startTime: 1 };
  } else if (view === "past") {
    and.push({ dateKey: { $lt: today } });
  }

  if (and.length) filter.$and = and;

  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 15, 1), 100);

  const [items, total] = await Promise.all([
    HallBooking.find(filter)
      .populate("hall", "name code")
      .sort(sort)
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    HallBooking.countDocuments(filter),
  ]);

  return {
    items,
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum) || 1,
  };
};

export const getBooking = async (id, user) => {
  await releaseExpiredHolds();

  const booking = await populateBooking(HallBooking.findById(id));

  if (!booking) {
    throw fail("Booking not found", 404);
  }

  if (
    user?.role === ROLES.GUEST &&
    String(booking.createdBy?._id || booking.createdBy) !== String(user._id)
  ) {
    throw fail("Booking not found", 404);
  }

  return booking;
};

export const updateBooking = async (id, data = {}, user) => {
  await releaseExpiredHolds();
  const manager = isManager(user);

  const booking = await HallBooking.findById(id);  
  if (!booking) throw fail("Booking not found", 404);

if (
  user?.role === ROLES.GUEST &&
  String(booking.createdBy?._id || booking.createdBy) !== String(user?._id)
) {
  throw fail("Booking not found", 404);
}


  if (!ACTIVE_STATUSES.includes(booking.status)) {
    throw fail("Only tentative or confirmed bookings can be edited");
  }

  if (data.customer) {
    booking.customer = buildCustomer({
      ...booking.toObject().customer,
      ...data.customer,
    });
  }

  if (data.eventType !== undefined) {
    if (!EVENT_TYPES.includes(data.eventType))
      throw fail("Select a valid event type");
    booking.eventType = data.eventType;
  }
  if (data.eventName !== undefined)
    booking.eventName = optionalText(data.eventName, 150);
  if (data.setupStyle !== undefined) {
    if (!SETUP_STYLES.includes(data.setupStyle))
      throw fail("Select a valid setup style");
    booking.setupStyle = data.setupStyle;
  }
  if (data.specialRequests !== undefined)
    booking.specialRequests = optionalText(data.specialRequests, 1000);
  if (data.internalNotes !== undefined)
    booking.internalNotes = optionalText(data.internalNotes, 1000);

  const scheduleKeys = [
    "hall",
    "eventDate",
    "startTime",
    "endTime",
    "expectedGuests",
  ];
  const scheduleChanged = scheduleKeys.some((key) => data[key] !== undefined);

  if (scheduleChanged) {
    const hallId = data.hall ?? booking.hall;
    const hallChanged = String(hallId) !== String(booking.hall);
    const hall = await Hall.findById(hallId);
    if (!hall || (hallChanged && !hall.isActive))
      throw fail("Hall not found", 404);

    const eventDate = data.eventDate ?? booking.dateKey;
    const startTime = data.startTime ?? booking.startTime;
    const endTime = data.endTime ?? booking.endTime;
    const schedule = parseSchedule({ eventDate, startTime, endTime });
    if (data.eventDate !== undefined && schedule.dateKey < toDayKey()) {
      throw fail("The event date cannot be in the past");
    }

    const expectedGuests = toNumber(
      data.expectedGuests ?? booking.expectedGuests,
      "Expected guests",
      {
        min: 1,
        integer: true,
        max: 100000,
      },
    );
    if (expectedGuests > hall.capacityMax) {
      throw fail(`${hall.name} can hold at most ${hall.capacityMax} guests`);
    }

    const conflicts = await findConflicts({
      hall,
      dateKey: schedule.dateKey,
      startMin: schedule.startMin,
      endMin: schedule.endMin,
      excludeId: booking._id,
    });
    if (conflicts.length) throw fail(conflictMessage(hall, conflicts), 409);

    if (hallChanged) {
      booking.hall = hall._id;
      booking.hallRate = hall.rate;
      booking.hallPricingType = hall.pricingType;
    }
    booking.eventDate = fromDayKey(schedule.dateKey);
    booking.dateKey = schedule.dateKey;
    booking.startTime = startTime;
    booking.endTime = endTime;
    booking.durationHours = schedule.durationHours;
    booking.expectedGuests = expectedGuests;
    booking.hallCharge = computeHallCharge(
      booking.hallPricingType,
      booking.hallRate,
      schedule.durationHours,
    );
  }

  if (data.catering !== undefined)
    booking.catering = await buildCateringLines(data.catering);
  if (data.extras !== undefined) booking.extras = buildExtras(data.extras);

  if (manager) {
    if (data.hallCharge !== undefined && data.hallCharge !== "") {
      booking.hallCharge = toNumber(data.hallCharge, "Hall charge", { min: 0 });
    }
    if (data.discountAmount !== undefined) {
      booking.discountAmount = toNumber(data.discountAmount || 0, "Discount", {
        min: 0,
      });
    }
    if (data.discountReason !== undefined)
      booking.discountReason = optionalText(data.discountReason, 200);
    if (data.taxPercent !== undefined && data.taxPercent !== "") {
      booking.taxPercent = toNumber(data.taxPercent, "Tax percent", {
        min: 0,
        max: 100,
      });
    }
  }

  booking.recalculate();

  if (
    manager &&
    data.advanceRequired !== undefined &&
    data.advanceRequired !== ""
  ) {
    booking.advanceRequired = Math.min(
      toNumber(data.advanceRequired, "Advance required", { min: 0 }),
      booking.totalAmount,
    );
  }

  autoConfirm(booking);
  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const confirmBooking = async (id, user) => {
  requireManager(user, "Only a manager or admin can confirm bookings");
  const booking = await HallBooking.findById(id);
  if (!booking) throw fail("Booking not found", 404);
  if (booking.status !== BANQUET_STATUS.TENTATIVE)
    throw fail("Only tentative bookings can be confirmed");

  booking.status = BANQUET_STATUS.CONFIRMED;
  booking.confirmedAt = new Date();
  booking.holdExpiresAt = null;
  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const cancelBooking = async (id, data = {}, user) => {
  requireManager(user, "Only a manager or admin can cancel bookings");
  const booking = await HallBooking.findById(id);
  if (!booking) throw fail("Booking not found", 404);
  if (!ACTIVE_STATUSES.includes(booking.status))
    throw fail("This booking cannot be cancelled");

  const reason = requireText(data.reason, "Cancellation reason", 300);
  const refundAmount = data.refundAmount
    ? toNumber(data.refundAmount, "Refund amount", { min: 0 })
    : 0;

  if (refundAmount > 0) {
    if (refundAmount > netPaid(booking))
      throw fail(`The maximum refund is ₹${netPaid(booking)}`);
    booking.payments.push(
      buildPayment(
        {
          amount: refundAmount,
          method: data.refundMethod,
          reference: data.refundReference,
          note: "Cancellation refund",
        },
        user,
        "refund",
      ),
    );
  }

  booking.status = BANQUET_STATUS.CANCELLED;
  booking.cancelledAt = new Date();
  booking.cancelledBy = user._id;
  booking.cancelReason = reason;
  booking.holdExpiresAt = null;

  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const completeBooking = async (id, data = {}, user) => {
  requireManager(user, "Only a manager or admin can complete bookings");
  const booking = await HallBooking.findById(id);
  if (!booking) throw fail("Booking not found", 404);
  if (booking.status !== BANQUET_STATUS.CONFIRMED)
    throw fail("Only confirmed bookings can be completed");
  if (booking.dateKey > toDayKey())
    throw fail("An event can be completed only on or after the event date");
  if (booking.balanceAmount > 0 && data.allowDues !== true) {
    throw fail(
      `Collect the remaining balance of ₹${booking.balanceAmount} first, or complete with dues`,
    );
  }

  booking.status = BANQUET_STATUS.COMPLETED;
  booking.completedAt = new Date();
  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const addPayment = async (id, data = {}, user) => {
  const booking = await HallBooking.findById(id);
  if (!booking) throw fail("Booking not found", 404);
  if (booking.status === BANQUET_STATUS.CANCELLED)
    throw fail("Payments cannot be added to a cancelled booking");

  const payment = buildPayment(data, user);

  if (payment.type === "refund") {
    requireManager(user, "Only a manager or admin can issue refunds");
    if (payment.amount > netPaid(booking))
      throw fail(`The maximum refund is ₹${netPaid(booking)}`);
  } else if (payment.amount > booking.balanceAmount) {
    throw fail(`The remaining balance is only ₹${booking.balanceAmount}`);
  }

  booking.payments.push(payment);
  booking.recalculate();
  autoConfirm(booking);
  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const voidPayment = async (id, paymentId, reason, user) => {
  requireManager(user, "Only a manager or admin can void payments");
  const booking = await HallBooking.findById(id);
  if (!booking) throw fail("Booking not found", 404);

  const payment = booking.payments.id(paymentId);
  if (!payment) throw fail("Payment not found", 404);
  if (payment.isVoided) throw fail("This payment is already voided");

  payment.isVoided = true;
  payment.voidReason = requireText(reason, "Void reason", 300);
  payment.voidedAt = new Date();
  payment.voidedBy = user._id;

  booking.recalculate();
  await booking.save();
  return populateBooking(HallBooking.findById(booking._id));
};

export const getCalendar = async ({ year, month } = {}) => {
  await releaseExpiredHolds();

  const y = Number(year) || new Date().getFullYear();
  const m = Number(month) || new Date().getMonth() + 1;
  if (m < 1 || m > 12) throw fail("Month must be between 1 and 12");

  const total = new Date(y, m, 0).getDate();
  const first = `${y}-${pad(m)}-01`;
  const last = `${y}-${pad(m)}-${pad(total)}`;

  const bookings = await HallBooking.find({
    dateKey: { $gte: first, $lte: last },
    ...blockingFilter(),
  })
    .populate("hall", "name code")
    .sort({ dateKey: 1, startTime: 1 })
    .lean();

  const byDay = new Map();
  bookings.forEach((b) => {
    if (!byDay.has(b.dateKey)) byDay.set(b.dateKey, []);
    byDay.get(b.dateKey).push({
      _id: b._id,
      bookingNumber: b.bookingNumber,
      status: b.status,
      eventType: b.eventType,
      eventName: b.eventName,
      customerName: b.customer?.name,
      hall: b.hall ? { _id: b.hall._id, name: b.hall.name } : null,
      startTime: b.startTime,
      endTime: b.endTime,
      expectedGuests: b.expectedGuests,
    });
  });

  const days = Array.from({ length: total }, (_, i) => {
    const date = `${y}-${pad(m)}-${pad(i + 1)}`;
    return { date, bookings: byDay.get(date) || [] };
  });

  return {
    year: y,
    month: m,
    firstWeekday: new Date(y, m - 1, 1).getDay(),
    days,
  };
};

export const getSummary = async () => {
  await releaseExpiredHolds();

  const now = new Date();
  const today = toDayKey(now);
  const monthStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  const monthEnd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
  )}`;
  const in30 = toDayKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30),
  );

  const sums = {
    _id: null,
    total: { $sum: "$totalAmount" },
    paid: { $sum: "$paidAmount" },
    refunded: { $sum: "$refundedAmount" },
  };
  const billable = [BANQUET_STATUS.CONFIRMED, BANQUET_STATUS.COMPLETED];

  const [statusRows, todayEvents, upcomingEvents, monthRows, allRows] =
    await Promise.all([
      HallBooking.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      HallBooking.countDocuments({ dateKey: today, ...blockingFilter() }),
      HallBooking.countDocuments({
        dateKey: { $gt: today, $lte: in30 },
        ...blockingFilter(),
      }),
      HallBooking.aggregate([
        {
          $match: {
            dateKey: { $gte: monthStart, $lte: monthEnd },
            status: { $in: billable },
          },
        },
        { $group: sums },
      ]),
      HallBooking.aggregate([
        { $match: { status: { $in: billable } } },
        { $group: sums },
      ]),
    ]);

  const byStatus = { tentative: 0, confirmed: 0, completed: 0, cancelled: 0 };
  statusRows.forEach((row) => {
    byStatus[row._id] = row.count;
  });

  const month = monthRows[0] || { total: 0, paid: 0, refunded: 0 };
  const all = allRows[0] || { total: 0, paid: 0, refunded: 0 };

  return {
    byStatus,
    todayEvents,
    upcomingEvents,
    monthRevenue: round2(month.total),
    monthCollected: round2(month.paid - month.refunded),
    outstanding: Math.max(round2(all.total - (all.paid - all.refunded)), 0),
  };
};
