import {
  connectConversation,
  InteractionToolError,
  PacedAudioSink,
} from "@soniox/node";
import { bookSlot, findSlots } from "./booking.js";
import { TOOLS } from "./tools.js";

const INSTRUCTIONS = `\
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
`;

const toolHandlers = (phone, conversation) => ({
  find_slots: (args) => findSlots(args),
  book_slot: ({ slot_id }) => {
    // The user's number identifies the user, so the booking is theirs.
    if (!phone.userNumber) {
      throw new InteractionToolError(
        "The user's number is withheld, so the booking can't be made by " +
          "phone. Ask them to call back from a number that shows.",
      );
    }
    return bookSlot(slot_id, phone.userNumber);
  },
  hang_up: async (_args, call) => {
    // Let the goodbye reach the user, then end the interaction.
    const speaking = call.getSnapshot().playing.length > 0;
    await conversation().waitForPlaybackIdle();
    const { transcript } = call.getSnapshot();
    const last = transcript.findLast((item) => item.type === "agent_output");
    if (speaking && last?.state === "cancelled") {
      throw new InteractionToolError(
        "The user interrupted the goodbye. Continue the conversation.",
      );
    }
    call.stopAfterPlayback();
    return "ok";
  },
});

/** Connects one phone call to Omnio. Call it for every call of the provider. */
export async function handleCall(phone) {
  const conversation = await connectConversation(
    {
      type: "create",
      model: "omnio-v1",
      voice: "Emma",
      instructions: INSTRUCTIONS,
      tools: TOOLS,
      timezone: "America/New_York",
      // The user dialed in, so Omnio answers first. For an outbound call, use
      // { mode: "user" }: the user who picks up speaks first.
      opening: { mode: "agent", text: "Elm Street Dental, how can I help?" },
      // The phone line's own format in both directions: no conversion.
      input_audio_format: "mulaw",
      input_sample_rate: 8000,
      output_audio_format: "mulaw",
      output_sample_rate: 8000,
      client_reference_id: phone.callId,
    },
    {
      tool_handlers: toolHandlers(phone, () => conversation),
      // Plays Omnio's speech, and reports how much of it the user heard.
      playback: new PacedAudioSink({
        write: (audio) => phone.play(audio),
        clear: () => phone.clear(),
        latency_s: 0.2, // from play() to the user's ear
      }),
      on: {
        ready: (ready) =>
          console.log(`call ${phone.callId}: ${ready.interaction_id}`),
        warning: (error) => console.warn(`call ${phone.callId}:`, error),
        error: (error) => console.error(`call ${phone.callId}:`, error),
        // The interaction is over, so the phone call ends too.
        ended: (end) => {
          console.log(
            `call ${phone.callId}: ended`,
            end.cause,
            end.reason ?? "",
          );
          phone.hangUp();
        },
      },
    },
  );

  try {
    for await (const audio of phone.audio()) conversation.sendAudio(audio);
  } finally {
    // The user hung up, or the call ended.
    await conversation.stop();
  }
}
