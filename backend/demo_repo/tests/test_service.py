from app.service import NoteService
from app.storage import NoteStore


def test_create_and_read_note():
    service = NoteService(NoteStore())
    note = service.create(1, "First note", "Explore RepoMind")
    assert service.get(1) == note
