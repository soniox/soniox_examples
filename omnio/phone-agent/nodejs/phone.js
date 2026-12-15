// The phone side of a call. Implement PhoneCall on top of the telephony
// provider. After the call ends, play, clear, and hangUp do nothing.
export class PhoneCall {
  /** The provider's id for the call. */
  callId;

  /** The user's phone number, or null if it is withheld. */
  userNumber;

  /**
   * The user's audio as 8 kHz μ-law, silence included. Ends when the call does.
   * Starts when the agent starts reading: drop the audio from before, when
   * Omnio was not connected yet.
   * @returns {AsyncIterable<Uint8Array>}
   */
  audio() {
    throw new Error("Not implemented");
  }

  /** Queue 8 kHz μ-law audio for the user. */
  play(audio) {
    throw new Error("Not implemented");
  }

  /** Drop all queued audio that has not played yet. */
  clear() {
    throw new Error("Not implemented");
  }

  /** End the phone call. */
  hangUp() {
    throw new Error("Not implemented");
  }
}
