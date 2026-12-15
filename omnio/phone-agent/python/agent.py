"""Connect one phone call to Soniox Omnio.

Call handle_call for every call of the telephony provider. It opens one
interaction, forwards audio both ways, reports the audio the user heard, and
runs the tools.
"""

import asyncio
import base64
import json
import logging
import os

from aiohttp import ClientSession, WSMsgType

from phone import PhoneCall
from playback import Playback
from tools import TOOLS, run_tool

SONIOX_API_KEY = os.environ["SONIOX_API_KEY"]
SONIOX_WS_URL = "wss://interactions-rt.soniox.com/v1/interactions-websocket"

log = logging.getLogger("phone-agent")

INSTRUCTIONS = """\
# Elm Street Dental phone line

You answer the phone for Elm Street Dental. Patients book at the Oak Avenue
and Riverside clinics. The user can't see a screen: say everything aloud.

## Booking an appointment

1. Establish the clinic, date range, and any time preference.
2. Check availability with find_slots. If the user changes the day, time, or
   clinic while you wait, search again with the new details.
3. Offer the earliest two or three times aloud, and let the user pick one
   or ask for others.
4. Read back the clinic, day, and time, and ask permission to book. Call
   book_slot after they agree.
5. Confirm the booking only when book_slot succeeds. If the slot was taken,
   offer to check availability again.

## Ending

- For anything other than appointments, say that the front desk will call
  back.
- Call hang_up when the user is finished.
"""


async def handle_call(phone: PhoneCall) -> None:
    try:
        await run_call(phone)
    finally:
        # The interaction is over, or could not start, so the phone call ends too.
        await phone.hang_up()


async def run_call(phone: PhoneCall) -> None:
    headers = {"Authorization": f"Bearer {SONIOX_API_KEY}"}
    async with (
        ClientSession() as http,
        http.ws_connect(SONIOX_WS_URL, headers=headers) as soniox,
    ):
        await soniox.send_json(
            {
                "type": "create",
                "model": "omnio-v1",
                "voice": "Emma",
                "instructions": INSTRUCTIONS,
                "tools": TOOLS,
                "timezone": "America/New_York",
                # The user dialed in, so Omnio answers first. For an outbound
                # call, use {"mode": "user"}: the user who picks up speaks first.
                "opening": {
                    "mode": "agent",
                    "text": "Elm Street Dental, how can I help?",
                },
                # The phone line's own format in both directions: no conversion.
                "input_audio_format": "mulaw",
                "input_sample_rate": 8000,
                "output_audio_format": "mulaw",
                "output_sample_rate": 8000,
                "client_reference_id": phone.call_id,
            }
        )
        ready = await asyncio.wait_for(soniox.receive_json(), timeout=20)
        if ready["type"] != "interaction_ready":
            log.error("could not start: %s", ready.get("error_message", ready))
            return
        log.info("call %s is interaction %s", phone.call_id, ready["interaction_id"])

        await asyncio.gather(
            forward_user_audio(phone, soniox),
            handle_soniox_messages(phone, soniox),
        )


async def forward_user_audio(phone: PhoneCall, soniox) -> None:
    async for audio in phone.audio():
        if soniox.closed:
            return
        await soniox.send_bytes(audio)
    # The user hung up, or the call ended.
    if not soniox.closed:
        await soniox.send_json({"type": "stop"})


async def handle_soniox_messages(phone: PhoneCall, soniox) -> None:
    playback = Playback(phone, soniox)
    tools: set[asyncio.Task] = set()
    ended = False
    try:
        async for message in soniox:
            if message.type != WSMsgType.TEXT:
                continue
            event = json.loads(message.data)
            kind = event["type"]
            if kind == "agent_output_start":
                playback.start(event["output_index"])
            elif kind == "agent_output_audio":
                audio = base64.b64decode(event["audio"])
                await playback.add_audio(event["output_index"], audio)
            elif kind == "agent_output_end":
                await playback.end(event["output_index"])
            elif kind == "agent_output_cancel":
                await playback.cancel(event["output_index"])
            elif kind == "tool_call":
                # Run tools outside this loop, so audio keeps flowing meanwhile.
                task = asyncio.create_task(run_tool(event, soniox, playback, phone))
                tools.add(task)
                task.add_done_callback(tools.discard)
            elif kind == "interaction_ended":
                ended = True
                log.info(
                    "interaction ended: %s %s", event["reason"], event["message"] or ""
                )
            elif kind == "error":
                ended = True
                log.error(
                    "soniox error: %s %s", event["error_type"], event["error_message"]
                )
        if not ended:
            log.error("call %s: the connection to Soniox dropped", phone.call_id)
    finally:
        for task in tools:
            task.cancel()
        # The interaction is over, so the phone call ends too.
        await phone.hang_up()
