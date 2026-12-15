// Stands in for the booking system. Slots live in memory. Replace the two functions
// with calls to a real calendar. They can be async.
import { InteractionToolError } from "@soniox/node";

const CLINICS = { oak_avenue: "Oak Avenue", riverside: "Riverside" };
const OPEN_TIMES = {
  oak_avenue: ["09:00", "11:30", "15:30", "16:15"],
  riverside: ["10:00", "14:00", "15:00", "17:00"],
};

const slotLabels = new Map(); // every slot offered so far
const bookings = new Map(); // slot_id -> the phone number that booked the slot

export function findSlots({ clinic, from_date, to_date, after }) {
  after ||= "00:00";
  const day = new Date(from_date);
  const lastDay = new Date(to_date);
  const isDate = (text) =>
    /^\d{4}-\d\d-\d\d$/.test(text) && !isNaN(new Date(text));
  const isTime = (text) => /^\d\d:\d\d$/.test(text);
  if (
    !Object.hasOwn(CLINICS, clinic) ||
    !isDate(from_date) ||
    !isDate(to_date) ||
    !isTime(after)
  ) {
    // Omnio reads the message, and can correct the call.
    throw new InteractionToolError(
      "Use a known clinic, YYYY-MM-DD dates, and HH:MM times.",
    );
  }

  const slots = [];
  for (; day <= lastDay; day.setUTCDate(day.getUTCDate() + 1)) {
    if (day.getUTCDay() % 6 === 0) continue; // a weekend
    const date = day.toISOString().slice(0, 10);
    for (const time of OPEN_TIMES[clinic]) {
      const id = `${clinic}_${date}_${time}`;
      if (time < after || bookings.has(id)) continue;
      const label = new Date(`${date}T${time}Z`).toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      });
      slotLabels.set(id, label);
      slots.push({ id, label });
      if (slots.length === 5) return { clinic: CLINICS[clinic], slots };
    }
  }
  return { clinic: CLINICS[clinic], slots };
}

export function bookSlot(slot_id, phoneNumber) {
  if (!slotLabels.has(slot_id)) return { status: "unknown_slot" };
  if (bookings.has(slot_id)) return { status: "slot_taken" };
  bookings.set(slot_id, phoneNumber);
  return { status: "booked", slot_id, label: slotLabels.get(slot_id) };
}
