"""The phone side of a call.

Implement PhoneCall on top of the telephony provider. Providers name these
parts differently, but offer the same ones: a media stream, playback
acknowledgments, and a way to clear queued audio.
"""

from collections.abc import AsyncIterator, Awaitable, Callable


class PhoneCall:
    """One phone call. After it ends, play, clear, and hang_up do nothing."""

    call_id: str  # the provider's id for the call
    user_number: str | None  # the user's phone number, or None if it is withheld

    def audio(self) -> AsyncIterator[bytes]:
        """The user's audio as 8 kHz mu-law, silence included.

        Ends when the call does. Starts when the agent starts reading: drop the
        audio from before, when Omnio was not connected yet.
        """
        raise NotImplementedError

    async def play(self, audio: bytes, on_played: Callable[[], Awaitable]) -> None:
        """Queue audio for the user.

        Await on_played once the provider confirms the user heard it.
        """
        raise NotImplementedError

    async def clear(self) -> None:
        """Drop all queued audio that hasn't played yet."""
        raise NotImplementedError

    async def hang_up(self) -> None:
        """End the phone call."""
        raise NotImplementedError
