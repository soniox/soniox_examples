import { InteractionWebhookTools, SonioxNodeClient } from "@soniox/node";
import express from "express";
import { bookSlot, findSlots, searches } from "./booking.js";

// A public HTTPS URL of this server, where Soniox calls the webhook tools.
const { PUBLIC_URL, WEBHOOK_SECRET } = process.env;
if (!PUBLIC_URL || !WEBHOOK_SECRET) {
  throw new Error("Set PUBLIC_URL and WEBHOOK_SECRET.");
}

const client = new SonioxNodeClient(); // reads SONIOX_API_KEY
const app = express();
app.use(express.json());
app.use(express.static("public"));

// Stands in for the sign-in of the app. Replace it: without a sign-in, anyone who
// finds the server can start interactions.
const signedInUser = (req) => "user_8812";

const INSTRUCTIONS = `\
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
`;

// The tools that run on this server. Soniox calls them with a token that the
// SDK signs for the user of the interaction, and hands back as the subject.
const webhooks = new InteractionWebhookTools(
  {
    find_slots: {
      description:
        "Find free appointment slots. Returns a search_id and up to 5 slots.",
      parameters: {
        type: "object",
        properties: {
          clinic: { type: "string", enum: ["oak_avenue", "riverside"] },
          from_date: { type: "string", description: "YYYY-MM-DD" },
          to_date: { type: "string", description: "YYYY-MM-DD" },
          after: { type: "string", description: "Earliest time, HH:MM" },
        },
        required: ["clinic", "from_date", "to_date"],
      },
      handler: (args) => findSlots(args),
    },
    book_slot: {
      description: "Book a slot the user agreed to.",
      parameters: {
        type: "object",
        properties: { slot_id: { type: "string" } },
        required: ["slot_id"],
      },
      handler: ({ slot_id }, { subject }) => bookSlot(slot_id, subject),
    },
  },
  { secret: WEBHOOK_SECRET },
);

app.post("/webhooks/:name", async (req, res) => {
  const { status, body } = await webhooks.handle({
    name: req.params.name,
    headers: req.headers,
    body: req.body,
  });
  res.status(status).json(body);
});

// The tool that runs in the browser.
const SHOW_SLOTS = {
  type: "function",
  name: "show_slots",
  description:
    "Show the slots from a find_slots search on the user's screen, so they can pick one.",
  parameters: {
    type: "object",
    properties: {
      search_id: {
        type: "string",
        description: "The search_id find_slots returned.",
      },
    },
    required: ["search_id"],
  },
};

app.post("/api/start-conversation", async (req, res) => {
  const user = signedInUser(req);
  if (!user) return res.sendStatus(401);

  const grant = await client.interactions.createGrant({
    model: "omnio-v1",
    voice: "Emma",
    instructions: INSTRUCTIONS,
    tools: [
      ...webhooks.definitions({ base_url: PUBLIC_URL, subject: user }),
      SHOW_SLOTS,
    ],
    timezone: "America/New_York",
    opening: { mode: "agent" },
    typing_enabled: true,
    user_events_enabled: true,
    // The clinic that the page shows as the conversation starts.
    initial_state: req.body.initial_state,
    client_reference_id: user,
  });

  // Keep the id to read or resume the interaction later.
  console.log(`${user} started interaction ${grant.interaction_id}`);
  res.json(grant);
});

// The slots of a find_slots search, for the page to render.
app.get("/api/searches/:id", (req, res) => {
  if (!signedInUser(req)) return res.sendStatus(401);
  const search = searches.get(req.params.id);
  if (search) res.json(search);
  else res.sendStatus(404);
});

app.listen(3000, (error) => {
  if (error) throw error;
  console.log("Open http://localhost:3000");
});
