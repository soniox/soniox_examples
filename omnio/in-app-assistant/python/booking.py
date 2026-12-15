"""Stands in for the booking service. Slots live in memory."""

from datetime import date, datetime, time, timedelta

CLINICS = {"oak_avenue": "Oak Avenue", "riverside": "Riverside"}
OPEN_TIMES = {
    "oak_avenue": [time(9, 0), time(11, 30), time(15, 30), time(16, 15)],
    "riverside": [time(10, 0), time(14, 0), time(15, 0), time(17, 0)],
}

searches: dict[str, dict] = {}  # search_id -> the search and its slots
slot_labels: dict[str, str] = {}  # every slot offered so far
bookings: dict[str, str] = {}  # slot_id -> the user who booked the slot


def find_slots(clinic: str, from_date: str, to_date: str, after: str = "") -> dict:
    """Up to five free slots. Raises ValueError for arguments it can't use."""
    if clinic not in CLINICS:
        raise ValueError(f"Unknown clinic {clinic!r}.")
    day = date.fromisoformat(from_date)
    last_day = date.fromisoformat(to_date)
    earliest = time.fromisoformat(after or "00:00")

    slots = []
    while day <= last_day and len(slots) < 5:
        for start in OPEN_TIMES[clinic] if day.weekday() < 5 else []:
            slot_id = f"{clinic}_{day}_{start:%H:%M}"
            if start >= earliest and slot_id not in bookings and len(slots) < 5:
                when = datetime.combine(day, start)
                label = f"{when:%a, %b} {when.day}, {when.hour % 12 or 12}:{when:%M %p}"
                slot_labels[slot_id] = label
                slots.append({"id": slot_id, "label": label})
        day += timedelta(days=1)

    search_id = f"search_{len(searches) + 1}"
    searches[search_id] = {
        "search_id": search_id,
        "clinic": clinic,
        "clinic_name": CLINICS[clinic],
        "slots": slots,
    }
    return searches[search_id]


def book_slot(slot_id: str, user: str) -> dict:
    if slot_id not in slot_labels:
        return {"status": "unknown_slot"}
    if slot_id in bookings:
        return {"status": "slot_taken"}
    bookings[slot_id] = user
    return {"status": "booked", "slot_id": slot_id, "label": slot_labels[slot_id]}
