"""The tools Omnio can call during a phone call, and the code that runs them."""

import asyncio
import json
import logging

import booking

log = logging.getLogger("phone-agent")

TOOLS = [
    {
        "type": "function",
        "name": "find_slots",
        "description": "Find free appointment slots. Returns up to 5 slots.",
        "parameters": {
            "type": "object",
            "properties": {
                "clinic": {"type": "string", "enum": ["oak_avenue", "riverside"]},
                "from_date": {"type": "string", "description": "YYYY-MM-DD"},
                "to_date": {"type": "string", "description": "YYYY-MM-DD"},
                "after": {"type": "string", "description": "Earliest time, HH:MM"},
            },
            "required": ["clinic", "from_date", "to_date"],
        },
        "timeout_seconds": 15,
    },
    {
        "type": "function",
        "name": "book_slot",
        "description": "Book a slot the user agreed to.",
        "parameters": {
            "type": "object",
            "properties": {"slot_id": {"type": "string"}},
            "required": ["slot_id"],
        },
        "timeout_seconds": 15,
    },
    {
        "type": "function",
        "name": "hang_up",
        "description": "End the call after you have said goodbye.",
        "parameters": {"type": "object", "properties": {}},
    },
]


async def run_tool(call: dict, soniox, playback, phone) -> None:
    """Run one tool_call and answer it with a tool_result."""
    reply = {"type": "tool_result", "call_id": call["call_id"]}
    try:
        arguments = json.loads(call["arguments"])
        if call["name"] == "find_slots":
            result = await booking.find_slots(**arguments)
            reply["result"] = json.dumps(result)
        elif call["name"] == "book_slot":
            # The user's number identifies them, so the booking is theirs.
            if not phone.user_number:
                reply["error"] = (
                    "The user's number is withheld, so the booking can't be "
                    "made by phone. Ask them to call back from a number that shows."
                )
            else:
                result = await booking.book_slot(
                    arguments["slot_id"], phone.user_number
                )
                reply["result"] = json.dumps(result)
        elif call["name"] == "hang_up":
            # Let the goodbye reach the user before ending the call.
            interruptions = playback.interruptions
            try:
                await asyncio.wait_for(playback.idle.wait(), timeout=15)
            except asyncio.TimeoutError:
                pass
            if playback.interruptions == interruptions:
                reply["result"] = "ok"
            else:
                reply["error"] = (
                    "The user interrupted the goodbye. Continue the conversation."
                )
        else:
            reply["error"] = f"Unknown tool {call['name']}."
    except (KeyError, TypeError, ValueError) as error:
        # A mistake in the arguments: tell Omnio, so it can call again.
        reply["error"] = f"Invalid arguments: {error}"
    except Exception:
        log.exception("tool %s failed", call["name"])
        reply["error"] = "The tool failed. Try again later."
    await soniox.send_json(reply)
    if call["name"] == "hang_up" and "result" in reply:
        # Ends the interaction. agent.py then ends the phone call.
        await soniox.send_json({"type": "stop"})
