import hmac
import os

import requests
from flask import Flask, abort, jsonify, request

from booking import book_slot, find_slots, searches

SONIOX_API_KEY = os.environ["SONIOX_API_KEY"]
# A public HTTPS URL of this server, where Soniox calls the webhook tools.
PUBLIC_URL = os.environ["PUBLIC_URL"]
WEBHOOK_SECRET = os.environ["WEBHOOK_SECRET"]

app = Flask(__name__, static_folder="public", static_url_path="")


def signed_in_user() -> str | None:
    """Stands in for the sign-in of the app.

    Replace it: without a sign-in, anyone who finds the server can start
    interactions.
    """
    return "user_8812"


INSTRUCTIONS = """\
You are the booking assistant inside the Elm Street Dental app.
Patients book at the Oak Avenue and Riverside clinics. The user sees the
clinics, and the times you show, and can choose a clinic or tap a time.

When someone wants an appointment:
1. Establish the clinic, date range, and any time preference. The clinic
   selected on the page is in the app state.
2. Check availability with find_slots. If the user changes clinics while
   it runs, use availability for the newly selected clinic.
3. Show matching times with show_slots. Mention the earliest suitable time
   aloud and let the user look at the others.
4. Once they pick a slot, confirm the clinic and time and ask permission
   to book. Call book_slot after they agree.
5. Confirm the booking only when book_slot succeeds. If the slot was taken,
   offer to check availability again.
"""


def webhook_tool(name: str, description: str, parameters: dict) -> dict:
    return {
        "type": "webhook",
        "name": name,
        "description": description,
        "parameters": parameters,
        "url": f"{PUBLIC_URL}/webhooks/{name}",
        "headers": {"Authorization": f"Bearer {WEBHOOK_SECRET}"},
        "send_session_headers": True,
    }


# The tools that run on this server.
WEBHOOK_TOOLS = [
    webhook_tool(
        "find_slots",
        "Find free appointment slots. Returns a search_id and up to 5 slots.",
        {
            "type": "object",
            "properties": {
                "clinic": {"type": "string", "enum": ["oak_avenue", "riverside"]},
                "from_date": {"type": "string", "description": "YYYY-MM-DD"},
                "to_date": {"type": "string", "description": "YYYY-MM-DD"},
                "after": {"type": "string", "description": "Earliest time, HH:MM"},
            },
            "required": ["clinic", "from_date", "to_date"],
        },
    ),
    webhook_tool(
        "book_slot",
        "Book a slot the user agreed to.",
        {
            "type": "object",
            "properties": {"slot_id": {"type": "string"}},
            "required": ["slot_id"],
        },
    ),
]


@app.post("/webhooks/<name>")
def run_webhook(name):
    sent = request.headers.get("Authorization", "")
    if not hmac.compare_digest(sent.encode(), f"Bearer {WEBHOOK_SECRET}".encode()):
        abort(401)
    # send_session_headers adds the client_reference_id of the interaction,
    # which the backend set to the signed-in user. Soniox leaves out the header
    # if the id contains characters other than ASCII.
    user = request.headers["X-Soniox-Client-Reference-Id"]
    args = request.get_json()
    try:
        if name == "find_slots":
            return find_slots(**args)
        if name == "book_slot":
            return book_slot(args["slot_id"], user)
    except (KeyError, TypeError, ValueError):
        # Omnio learns only the status code of a failed call. Describe a mistake
        # that Omnio can correct in a successful response.
        if name == "book_slot":
            return jsonify(error="Use a slot_id that find_slots returned.")
        return jsonify(error="Use a known clinic, YYYY-MM-DD dates, and HH:MM times.")
    abort(404)


# The tool that runs in the browser.
SHOW_SLOTS = {
    "type": "function",
    "name": "show_slots",
    "description": "Show the slots from a find_slots search on the user's screen, so they can pick one.",
    "parameters": {
        "type": "object",
        "properties": {
            "search_id": {
                "type": "string",
                "description": "The search_id find_slots returned.",
            }
        },
        "required": ["search_id"],
    },
}


@app.post("/api/start-conversation")
def start_conversation():
    user = signed_in_user()
    if not user:
        abort(401)

    response = requests.post(
        "https://api.soniox.com/v1/interactions",
        headers={"Authorization": f"Bearer {SONIOX_API_KEY}"},
        json={
            "model": "omnio-v1",
            "voice": "Emma",
            "instructions": INSTRUCTIONS,
            "tools": [*WEBHOOK_TOOLS, SHOW_SLOTS],
            "timezone": "America/New_York",
            "opening": {"mode": "agent"},
            "typing_enabled": True,
            "user_events_enabled": True,
            # The clinic that the page shows as the conversation starts.
            "initial_state": request.get_json().get("initial_state"),
            "client_reference_id": user,
        },
        timeout=10,
    )
    if not response.ok:
        app.logger.error("Could not create an interaction: %s", response.text)
        abort(502)
    interaction = response.json()

    # Keep the id to read or resume the interaction later.
    print(f"{user} started interaction {interaction['interaction_id']}")
    # The grant for the browser: the URL and the single-use key to connect with.
    return interaction


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/api/searches/<search_id>")
def get_search(search_id):
    """The slots of a find_slots search, for the page to render."""
    if not signed_in_user():
        abort(401)
    if search_id not in searches:
        abort(404)
    return searches[search_id]
