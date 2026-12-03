"""Asistan eyleminin kitabı yanlış rafa taşımadığını kanıtlar.

Eylem uygulanırken kitabın mevcut kaydı aranıyor ve bulunamazsa raf
"okuyacağım" varsayılıyordu. Arama "bıraktım" rafını kapsamadığı için
bırakılan bir kitabı favorilemek onu sessizce okuma listesine geri taşıyordu.
"""
import os
from uuid import uuid4

os.environ.setdefault("DATABASE_PATH", "data/test_chat_action.db")
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)

KITAP = "martin-eden"


def _kayit_ol() -> None:
    response = client.post("/auth/register", json={
        "display_name": "Ada", "email": f"ada-{uuid4()}@example.com", "password": "guvenli-parola",
    })
    assert response.status_code == 201, response.text


def _raf() -> str:
    profil = client.get("/me/profile").json()
    for anahtar, raf in (("read_books", "read"), ("reading_books", "reading"),
                         ("to_read_books", "to_read"), ("abandoned_books", "abandoned")):
        if any(item["id"] == KITAP for item in profil.get(anahtar) or []):
            return raf
    return "yok"


def test_birakilan_kitabi_favorilemek_rafi_degistirmez() -> None:
    _kayit_ol()
    client.put("/me/library", json={"book_id": KITAP, "shelf": "abandoned", "is_favorite": False})
    assert _raf() == "abandoned"

    sonuc = client.post("/me/chat/actions/execute", json={
        "action": {"action_type": "favorite", "book_id": KITAP, "book_title": "Martin Eden",
                   "arguments": {}, "confirmation": "Onaylıyor musun?"},
        "idempotency_key": str(uuid4()),
    })

    assert sonuc.status_code == 200, sonuc.text
    assert sonuc.json()["is_favorite"] is True
    assert _raf() == "abandoned", "favorileme kitabı bıraktıklarından çıkardı"


def test_asistan_kitabi_biraktim_rafina_alabilir() -> None:
    _kayit_ol()
    client.put("/me/library", json={"book_id": KITAP, "shelf": "reading", "is_favorite": False})

    sonuc = client.post("/me/chat/actions/execute", json={
        "action": {"action_type": "add_to_library", "book_id": KITAP, "book_title": "Martin Eden",
                   "arguments": {"shelf": "abandoned"}, "confirmation": "Onaylıyor musun?"},
        "idempotency_key": str(uuid4()),
    })

    assert sonuc.status_code == 200, sonuc.text
    assert _raf() == "abandoned"
