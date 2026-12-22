"""HTTP boundary for the Atlas Notes demo."""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .service import NoteService
from .storage import NoteStore


class NoteInput(BaseModel):
    title: str
    body: str = ""


app = FastAPI(title="Atlas Notes")
service = NoteService(NoteStore())


@app.post("/notes/{note_id}")
def create_note(note_id: int, data: NoteInput):
    try:
        return service.create(note_id, data.title, data.body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/notes/{note_id}")
def get_note(note_id: int):
    note = service.get(note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    return note
