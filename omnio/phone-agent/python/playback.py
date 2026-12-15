"""Omnio's speech on its way to the user, and how much of it the user heard."""

import asyncio
from functools import partial

BYTES_PER_SECOND = 8000  # 8 kHz mu-law, one byte per sample
SLICE_BYTES = 1600  # 200 ms: how finely playback is confirmed


class Playback:
    """Omnio's speech on its way to the user.

    Audio handed to the phone line waits in the provider's buffer before the
    user hears it. It goes out in slices, and the provider confirms each one
    once it has played. Positions reported to Soniox count confirmed slices only.
    """

    def __init__(self, phone, soniox):
        self.phone = phone
        self.soniox = soniox
        self.unplayed: dict[int, list[bytes]] = {}  # output_index -> slices
        self.played_bytes: dict[int, int] = {}
        self.ended: set[int] = set()
        # Goes up with every clear. A confirmation that arrives for a slice
        # sent before the last clear is ignored.
        self.generation = 0
        self.interruptions = 0  # cancelled outputs
        self.idle = asyncio.Event()
        self.idle.set()

    def start(self, index: int) -> None:
        self.unplayed[index] = []
        self.played_bytes[index] = 0
        self.idle.clear()

    async def add_audio(self, index: int, audio: bytes) -> None:
        if index not in self.unplayed:
            return  # already cancelled
        for i in range(0, len(audio), SLICE_BYTES):
            piece = audio[i : i + SLICE_BYTES]
            self.unplayed[index].append(piece)
            await self._send_slice(index, piece)

    async def end(self, index: int) -> None:
        self.ended.add(index)
        if index in self.unplayed and not self.unplayed[index]:
            await self._finish(index)

    async def cancel(self, index: int) -> None:
        """The user interrupted: stop this output and report what played."""
        if index not in self.unplayed:
            return
        self.generation += 1
        self.interruptions += 1
        await self.phone.clear()
        await self._finish(index)
        # Clearing also dropped any output queued behind this one. Send it again.
        # Confirmations can arrive during the sends and shorten the lists, so
        # list what to send first.
        dropped = [
            (other, piece)
            for other, slices in self.unplayed.items()
            for piece in slices
        ]
        for other, piece in dropped:
            await self._send_slice(other, piece)

    async def _send_slice(self, index: int, piece: bytes) -> None:
        on_played = partial(self._confirm, self.generation, index)
        await self.phone.play(piece, on_played)

    async def _confirm(self, generation: int, index: int) -> None:
        """The user heard the oldest unplayed slice of this message."""
        if generation != self.generation or not self.unplayed.get(index):
            return
        self.played_bytes[index] += len(self.unplayed[index].pop(0))
        if index in self.ended and not self.unplayed[index]:
            await self._finish(index)
        else:
            await self._report(index, done=False)

    async def _finish(self, index: int) -> None:
        await self._report(index, done=True)
        del self.unplayed[index], self.played_bytes[index]
        self.ended.discard(index)
        if not self.unplayed:
            self.idle.set()

    async def _report(self, index: int, done: bool) -> None:
        if self.soniox.closed:
            return
        await self.soniox.send_json(
            {
                "type": "position",
                "output_index": index,
                "played_s": self.played_bytes[index] / BYTES_PER_SECOND,
                "done": done,
            }
        )
