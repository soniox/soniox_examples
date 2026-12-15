// The tools Omnio can call during a phone call.
export const TOOLS = [
  {
    type: "function",
    name: "find_slots",
    description: "Find free appointment slots. Returns up to 5 slots.",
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
    timeout_seconds: 15,
  },
  {
    type: "function",
    name: "book_slot",
    description: "Book a slot the user agreed to.",
    parameters: {
      type: "object",
      properties: { slot_id: { type: "string" } },
      required: ["slot_id"],
    },
    timeout_seconds: 15,
  },
  {
    type: "function",
    name: "hang_up",
    description: "End the call after you have said goodbye.",
    parameters: { type: "object", properties: {} },
  },
];
