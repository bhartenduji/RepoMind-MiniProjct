"""In-memory storage for the Atlas Notes demo."""

from dataclasses import dataclass


@dataclass
class Note:
    id: int
    title: str
    body: str


class NoteStore:
    def __init__(self) -> None:
        self._notes: dict[int, Note] = {}

    def save(self, note: Note) -> Note:
        self._notes[note.id] = note
        return note

    def find(self, note_id: int) -> Note | None:
        return self._notes.get(note_id)
