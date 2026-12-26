"""Asistan, konuşmada hiç göstermediği ama kişinin rafında olan kitaba da işlem önerir.

Kitaplıktaki kitap yalnızca adıyla seçilir; soru ya da başka bir istek işlem sayılmaz.
"""
import asyncio

import pytest

from app.services.ai.assistant_actions import pending_action
from app.services.ai.assistant_prompt import names_book
from app.services.ai.chatbot import BookChatbot


def _book(title: str, **fields) -> dict:
    return {"id": title, "title": title, "author": "Yazar", "genre": "Roman", **fields}


LIBRARY = [_book("İstanbul Hatırası"), _book("Martin Eden"), _book("Suç ve Ceza"), _book("Suç"),
           _book("Dava"), _book("1984"), _book("Sis Denizi", is_custom=True)]


def _action(message: str, **kwargs) -> dict | None:
    return pending_action(message, library_books=LIBRARY, **kwargs)


@pytest.mark.parametrize(("message", "title", "action_type", "arguments"), [
    ("İstanbul Hatırası'nda 430. sayfadayım", "İstanbul Hatırası", "update_progress", {"current_page": 430}),
    ("istanbul hatırasında 430. sayfada kaldım", "İstanbul Hatırası", "update_progress", {"current_page": 430}),
    ("Martin Eden 120. sayfa olarak kaydet", "Martin Eden", "update_progress", {"current_page": 120}),
    ("Martin Eden'i 120. sayfada bıraktım", "Martin Eden", "update_progress", {"current_page": 120}),
    ("1984'te 40. sayfaya geldim", "1984", "update_progress", {"current_page": 40}),
    ("Martin Eden'i bitirdim", "Martin Eden", "finish_book", {}),
    ("Martin Eden'e başladım", "Martin Eden", "add_to_library", {"shelf": "reading"}),
    ("Martin Eden'i yarıda bıraktım", "Martin Eden", "add_to_library", {"shelf": "abandoned"}),
    ("Suç ve Ceza'yı favorilerime ekle", "Suç ve Ceza", "favorite", {}),
    ("Dava'yı bitirdim", "Dava", "finish_book", {}),
    ("Sis Denizi'ni bitirdim", "Sis Denizi", "finish_book", {}),
    ("Martin Eden 150 TL'ye düşünce haber ver", "Martin Eden", "set_price_alert", {"target_price_minor": 15000}),
])
def test_a_named_library_book_gets_a_proposal(message, title, action_type, arguments) -> None:
    action = _action(message)
    assert action, message
    assert (action["book_title"], action["action_type"], action["arguments"]) == (title, action_type, arguments)


@pytest.mark.parametrize("message", [
    "Bunu bitirdim",                                      # ad yok, tahmin yürütülmez
    "İkinci kitabı favorilerime ekle",
    "Martin Eden'i bitirdim, benzer bir kitap öner",      # başka istek
    "Martin Eden'i bitirdim, sonunu açıklar mısın",
    "Martin Eden'i bitirdim mi?",                         # soru
    "Suç ve Ceza'da kaçıncı sayfada kaldım",
    "Suç ve Ceza'yı favorilerimden çıkar",                # tersi istenmiş
    "Martin Eden'den bir alıntı ekle",                    # rafla ilgisiz ekleme
    "Davamı bitirdim",                                    # kısa ad, başka sözcüğün parçası
    "Martin Eden'i bitirdim, Suç ve Ceza'ya başladım",    # iki kitap
    "Martin Eden beni çok etkiledi",
])
def test_unclear_or_different_requests_are_left_to_the_assistant(message) -> None:
    assert _action(message) is None, message


def test_books_shown_in_the_conversation_still_come_first() -> None:
    shown = [_book("Tutunamayanlar")]
    assert _action("bunu okuyacaklarıma ekle", recent_books=shown)["book_title"] == "Tutunamayanlar"
    assert _action("Martin Eden'i bitirdim", recent_books=shown)["book_title"] == "Martin Eden"


def test_title_is_recognised_however_the_capital_i_is_typed() -> None:
    assert names_book("istanbul hatırası ne anlatıyor", "İstanbul Hatırası")


def _reply(message: str):
    shelves = {f"{name}_books": [] for name in ("reading", "to_read", "read", "abandoned", "favorite")}
    profile = {**shelves, "reading_books": LIBRARY}
    return asyncio.run(BookChatbot(None, None, "unused").reply(message, profile, {}))


def test_chat_asks_for_confirmation() -> None:
    reply = _reply("İstanbul Hatırası'nda 430. sayfadayım")
    assert reply.intent == "action"
    assert reply.pending_action.arguments == {"current_page": 430}
    assert "Onaylıyor musun?" in reply.answer


def test_price_alert_on_a_personal_book_is_explained_before_confirmation() -> None:
    reply = _reply("Sis Denizi 100 TL'ye düşünce haber ver")
    assert reply.pending_action is None
    assert "katalogdaki kitaplar" in reply.answer
