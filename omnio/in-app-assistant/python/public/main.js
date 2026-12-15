import { BrowserConversation, InteractionToolError } from "@soniox/client";

const $ = (selector) => document.querySelector(selector);

const conversation = new BrowserConversation({
  // Runs on start(). The server creates the interaction.
  get_grant: async ({ initial_state, signal }) => {
    const response = await fetch("/api/start-conversation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initial_state }),
      signal,
    });
    if (!response.ok) throw new Error(`Could not start (${response.status}).`);
    return response.json();
  },
  tool_handlers: { show_slots: showSlots },
});

// Start inside the click, so the browser allows audio. The page shows a
// failed start from the snapshot.
$("#start").onclick = () => conversation.start().catch(() => {});
$("#stop").onclick = () => conversation.stop();

$("#typing").onsubmit = async (event) => {
  event.preventDefault();
  const input = event.target.elements.text;
  const text = input.value;
  input.value = "";
  // Put the text back if the connection could not carry it.
  if (!(await conversation.sendUserText(text))) input.value = text;
};

const STATUS = {
  connecting: "Connecting…",
  live: "Listening",
  stopping: "Ending…",
};

conversation.subscribe(() => {
  const { status, transcript, hearing, end, error } =
    conversation.getSnapshot();
  const active = status !== "idle" && status !== "ended";
  $("#start").hidden = active;
  $("#stop").hidden = !active;
  for (const control of $("#typing").elements) {
    control.disabled = status !== "live";
  }
  $("#status").textContent =
    error?.message || endMessage(end) || STATUS[status] || "";

  // Spoken and typed input, and Omnio's speech. After an interruption, the
  // SDK trims the text to the part the user heard.
  const lines = transcript
    .filter((item) => /user_input|agent_output/.test(item.type) && item.text)
    .map((item) => {
      const line = document.createElement("li");
      line.className = item.type;
      line.textContent = item.text;
      return line;
    });
  $("#conversation").replaceChildren(...lines);
  $("#caption").textContent = hearing.final + hearing.nonfinal;
});

function endMessage(end) {
  if (end?.cause === "connection_lost") return "Connection lost";
  if (end?.reason && end.reason !== "client_stop")
    return `Ended: ${end.reason}`;
}

conversation.on("warning", (error) => {
  console.warn(error);
  const { type, reason } = error.raw ?? {};
  if (type === "user_text_rejected") {
    $("#caption").textContent = `Message not sent (${reason}).`;
  }
});

// Omnio calls show_slots: show the slots, and return the card as shown, so the
// user can say "the second one".
async function showSlots({ search_id }) {
  const response = await fetch(
    `/api/searches/${encodeURIComponent(search_id)}`,
  );
  if (!response.ok) throw new InteractionToolError(`No search ${search_id}.`);
  const { clinic_name, slots } = await response.json();

  const heading = document.createElement("h2");
  heading.textContent = `Free times at ${clinic_name}`;
  const buttons = slots.map((slot) => {
    const button = document.createElement("button");
    button.textContent = slot.label;
    button.onclick = () => {
      press(button, buttons);
      // Omnio gets the choice, though the user never spoke its label.
      conversation.sendEvent("user", { event: "slot_selected", ...slot });
    };
    return button;
  });
  $("#slots").replaceChildren(heading, ...buttons);
  $("#slots").hidden = false;
  return { card: "slots", clinic: clinic_name, slots };
}

// book_slot runs on the server, and the browser still gets its result.
conversation.on("tool_result", (call, result) => {
  if (call.name !== "book_slot" || result.status !== "ok") return;
  const { status, label } = JSON.parse(result.output);
  if (status === "booked") $("#slots").replaceChildren(`Booked: ${label}`);
});

// The selected clinic is state, not an event: Omnio uses it when the user next
// asks, without remarking on it.
const clinics = [...$("#clinics").children];

function selectClinic(button) {
  press(button, clinics);
  conversation.setAppState(
    "clinic",
    `${button.textContent.trim()} (${button.dataset.clinic})`,
  );
}

function press(pressed, buttons) {
  for (const button of buttons) {
    button.setAttribute("aria-pressed", button === pressed);
  }
}

for (const button of clinics) button.onclick = () => selectClinic(button);
selectClinic(clinics[0]);
