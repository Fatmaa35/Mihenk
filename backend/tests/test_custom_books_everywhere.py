"""Kişinin kendi eklediği kitap, katalog kitabının çalıştığı her yerde çalışır.

Bu kitaplar `user_custom_books` tablosunda durur. Fiyat araması, raf kaydı ve
asistan eylemleri yalnızca kataloğa baktığı için "Kitap bulunamadı" diyordu.
"""
import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient

from app import runtime
from app.main import app
from app.services.ai.assistant_prompt import MAX_CONTEXT_BOOKS, collect_library
from app.services.ai.chatbot import BookChatbot
from app.services.pricing.live_lookup import LivePriceLookups, StorePacer, inline_spawn
from app.services.pricing.retailer_discovery import same_book


def _signed_in() -> TestClient:
    client = TestClient(app)
    assert client.post("/auth/register", json={
        "display_name": "Ada", "email": f"ada-{uuid4()}@example.com", "password": "guvenli-parola",
    }).status_code == 201
    return client


def _add(client: TestClient, **fields) -> str:
    created = client.post("/me/custom-books", json={
        "title": "Sis Denizi", "author": "Deniz Kaya", "shelf": "to_read", "total_pages": 200, **fields,
    })
    assert created.status_code == 201, created.text
    return created.json()["id"]


def _book(client: TestClient, book_id: str) -> dict:
    return client.get(f"/books/{book_id}/details").json()["book"]


def _execute(client: TestClient, book_id: str, action_type: str, arguments: dict):
    key = str(uuid4())
    return key, client.post("/me/chat/actions/execute", json={
        "action": {"action_type": action_type, "book_id": book_id, "book_title": "Sis Denizi",
                   "arguments": arguments, "confirmation": "Onaylıyor musun?"},
        "idempotency_key": key,
    })


def test_stores_are_searched_and_the_price_stays_out_of_the_catalog(monkeypatch) -> None:
    searched = []

    def finder(book, retailer_id, known_url):
        searched.append((book["title"], book["author"]))
        return {"state": "found", "message": None, "offer": {
            "book_id": book["id"], "price_minor": 18900, "currency": "TRY",
            "product_url": "https://example.com/sis", "stock_status": "in_stock"}}

    def refuse_save(_offer):
        raise AssertionError("Kişisel kitabın kimliği ortak kataloğa yazılmamalı.")

    lookups = LivePriceLookups(retailers=("kitapsec",), finder=finder, spawn=inline_spawn,
                               pacer=StorePacer(gap=0))
    monkeypatch.setattr("app.routers.pricing.live_lookups", lookups)
    client = _signed_in()
    book_id = _add(client)
    monkeypatch.setattr(runtime.repository, "save_retail_offer", refuse_save)
    events = []
    monkeypatch.setattr(runtime.repository, "application_event", lambda *args, **_: events.append(args))

    assert client.post(f"/books/{book_id}/offers/live").status_code == 202
    result = client.get(f"/books/{book_id}/offers/live").json()
    assert searched == [("Sis Denizi", "Deniz Kaya")]
    assert result["found"] == 1 and result["retailers"][0]["price_minor"] == 18900
    assert not [args for args in events if "live_price_lookup" in args]

    assert _signed_in().post(f"/books/{book_id}/offers/live").status_code == 404


def test_shelf_and_progress_are_saved_without_losing_the_favorite() -> None:
    client = _signed_in()
    book_id = _add(client, is_favorite=True)
    saved = client.put("/me/library", json={
        "book_id": book_id, "shelf": "reading", "current_page": 40, "total_pages": 200})
    assert saved.status_code == 200, saved.text
    book = _book(client, book_id)
    assert (book["shelf"], book["current_page"], book["is_favorite"]) == ("reading", 40, True)
    assert (book["title"], book["author"]) == ("Sis Denizi", "Deniz Kaya")


def test_removing_really_removes_and_only_for_the_owner() -> None:
    client, stranger = _signed_in(), _signed_in()
    book_id = _add(client)
    stranger.delete(f"/me/library/{book_id}")
    assert stranger.put("/me/library", json={"book_id": book_id, "shelf": "read"}).status_code == 404
    assert _book(client, book_id)["shelf"] == "to_read"
    assert client.delete(f"/me/library/{book_id}").status_code == 204
    assert client.get(f"/books/{book_id}/details").status_code == 404


def test_assistant_actions_apply_and_can_be_undone() -> None:
    client = _signed_in()
    book_id = _add(client)
    key, done = _execute(client, book_id, "update_progress", {"current_page": 60})
    assert done.status_code == 200, done.text
    assert (_book(client, book_id)["shelf"], _book(client, book_id)["current_page"]) == ("reading", 60)
    assert client.post(f"/me/chat/actions/{key}/undo").status_code == 200
    assert (_book(client, book_id)["shelf"], _book(client, book_id)["current_page"]) == ("to_read", 0)


def test_price_alert_on_a_personal_book_is_explained() -> None:
    client = _signed_in()
    _, refused = _execute(client, _add(client), "set_price_alert", {"target_price_minor": 10000})
    assert refused.status_code == 422
    assert "katalogdaki kitaplar" in refused.json()["detail"]


class _Explainer:
    enabled = True

    async def answer_book_question(self, question, **_):
        return f"model: {question}"


def _profile(**shelves) -> dict:
    empty = {f"{shelf}_books": [] for shelf in ("reading", "to_read", "read", "abandoned", "favorite")}
    return {**empty, **shelves}


def _own(title: str, **fields) -> dict:
    return {"id": title, "title": title, "author": "Deniz Kaya", "genre": "Genel", "is_custom": True, **fields}


def _reply(message: str, profile: dict):
    return asyncio.run(BookChatbot(None, _Explainer(), "unused").reply(message, profile, {}))


def test_library_question_covers_every_shelf() -> None:
    profile = _profile(to_read_books=[_own("Sis Denizi")], read_books=[_own(f"Kitap {n}") for n in range(5)])
    reply = _reply("Kitaplığımda ne var?", profile)
    assert reply.intent == "library"
    assert "6 kitap" in reply.answer and "Sis Denizi" in reply.answer and "ve 2 kitap daha" in reply.answer
    assert "henüz bir kayıt yok" in _reply("Şu an ne okuyorum?", profile).answer


def test_question_about_a_named_library_book_goes_to_the_model() -> None:
    profile = _profile(to_read_books=[_own("Sis Denizi")])
    assert _reply("Kitaplığımdaki Sis Denizi ne anlatıyor?", profile).intent == "general"


def test_named_book_stays_in_context_when_the_library_is_large() -> None:
    profile = _profile(read_books=[_own(f"Kitap {n:03}") for n in range(MAX_CONTEXT_BOOKS + 20)] + [_own("Sis Denizi")])
    library = collect_library(profile, "Sis Denizi nasıl bitiyordu?")
    assert library["books"][0]["title"] == "Sis Denizi"
    assert len(library["books"]) == MAX_CONTEXT_BOOKS


def test_unknown_author_does_not_rule_out_an_exact_title() -> None:
    offer = {"canonical_title": "Sis Denizi", "author": "Deniz Kaya"}
    assert same_book({"title": "Sis Denizi", "author": "Bilinmeyen yazar"}, offer)
    assert not same_book({"title": "Sis", "author": "Bilinmeyen yazar"}, offer)
    assert not same_book({"title": "Sis Denizi", "author": "Başka Biri"}, offer)
