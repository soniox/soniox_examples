"""Stands in for the booking system. Slots live in memory.

Replace these two functions with calls to a real calendar. They are async,
so a slow calendar doesn't hold up the call's audio.
"""

from datetime import date, datetime, time, timedelta

CLINICS = {"oak_avenue": "Oak Avenue", "riverside": "Riverside"}
OPEN_TIMES = {
    "oak_avenue": [time(9, 0), time(11, 30), time(15, 30), time(16, 15)],
    "riverside": [time(10, 0), time(14, 0), time(15, 0), time(17, 0)],
}

slot_labels: dict[str, str] = {}  # every slot offered so far
bookings: dict[str, str] = {}  # slot_id -> the phone number that booked it


async def find_slots(
    clinic: str, from_date: str, to_date: str, after: str = ""
) -> dict:
    """Up to five free slots. Raises ValueError for arguments it can't use."""
    if clinic not in OPEN_TIMES:
        raise ValueError(f"Unknown clinic {clinic!r}.")
    day = date.fromisoformat(from_date)
    last_day = date.fromisoformat(to_date)
    earliest = time.fromisoformat(after or "00:00")

    slots = []
    while day <= last_day and len(slots) < 5:
        if day.weekday() < 5:
            for start in OPEN_TIMES[clinic]:
                slot_id = f"{clinic}_{day:%Y%m%d}_{start:%H%M}"
                if start >= earliest and slot_id not in bookings and len(slots) < 5:
                    when = datetime.combine(day, start)
                    label = (
                        f"{when:%A %B} {when.day}, {when.hour % 12 or 12}:{when:%M %p}"
                    )
                    slots.append({"id": slot_id, "label": label})
                    slot_labels[slot_id] = label
        day += timedelta(days=1)
    return {"clinic": CLINICS[clinic], "slots": slots}


async def book_slot(slot_id: str, phone_number: str) -> dict:
    """Book a slot for the user's phone number."""
    if slot_id not in slot_labels:
        return {"status": "unknown_slot"}
    if slot_id in bookings:
        return {"status": "slot_taken"}
    bookings[slot_id] = phone_number
    return {"status": "booked", "slot_id": slot_id, "label": slot_labels[slot_id]}
