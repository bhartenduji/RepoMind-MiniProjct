"""Business rules for the Atlas Notes demo."""

from .storage import Note, NoteStore


class NoteService:
    def __init__(self, store: NoteStore) -> None:
        self.store = store

    def create(self, note_id: int, title: str, body: str) -> Note:
        if not title.strip():
            raise ValueError("A note needs a title")
        if self.store.find(note_id):
            raise ValueError("Note already exists")
        return self.store.save(Note(note_id, title.strip(), body))

    def get(self, note_id: int) -> Note | None:
        return self.store.find(note_id)
