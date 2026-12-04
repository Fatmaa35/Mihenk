"""Gemini hatalarının sebebi kaydedilmeli, arama reddi asistanı susturmamalı.

Üretimde asistan "edebiyat danışmanına ulaşamadım" diyordu ve sebebi
hiçbir yere yazılmıyordu: kota mı, model adı mı, arama aracının reddi mi
ayırt edilemiyordu. Arama aracı ayrı bir yetkilendirmeye tabi olduğu için
tek bir ret bütün sohbeti kapatıyordu.
"""
import asyncio

import pytest

from app.services.ai.gemini import GeminiExplainer, GeminiUnavailable


class Yanit:
    text = "Modernizm biçimi öne alan akımdır."
    candidates = []
    usage_metadata = None


def _explainer(olaylar, web_search=True):
    return GeminiExplainer("gizli-anahtar", "gemini-2.5-flash", True,
                           olaylar.append, web_search=web_search)


def _models(explainer, monkeypatch, davranis):
    """generate_content'i davranışa göre değiştirir."""
    from google import genai

    class Models:
        def __init__(self):
            self.cagrilar = []

        def generate_content(self, **kwargs):
            self.cagrilar.append(kwargs)
            return davranis(len(self.cagrilar), kwargs)

    models = Models()
    monkeypatch.setattr(genai, "Client", lambda api_key=None: type("C", (), {"models": models})())
    return models


def test_search_rejection_falls_back_to_an_answer_without_search(monkeypatch) -> None:
    olaylar: list[dict] = []
    explainer = _explainer(olaylar)

    def davranis(sira, kwargs):
        if kwargs["config"].tools:
            raise RuntimeError("Search Grounding is not supported for this key")
        return Yanit()

    models = _models(explainer, monkeypatch, davranis)
    answer = asyncio.run(explainer.answer_book_question("Modernizm nedir?"))
    assert answer.startswith("Modernizm")
    assert answer.sources == []
    assert len(models.cagrilar) == 2
    assert [olay["success"] for olay in olaylar] == [False, True]
    assert olaylar[0]["failure"]["search_attempt"] is True


def test_failure_records_the_reason_without_leaking_the_key(monkeypatch) -> None:
    olaylar: list[dict] = []
    explainer = _explainer(olaylar, web_search=False)

    def davranis(sira, kwargs):
        raise RuntimeError("401 invalid api key gizli-anahtar reddedildi")

    _models(explainer, monkeypatch, davranis)
    with pytest.raises(GeminiUnavailable):
        asyncio.run(explainer.answer_book_question("Modernizm nedir?"))
    failure = olaylar[0]["failure"]
    assert failure["type"] == "RuntimeError"
    assert "invalid api key" in failure["message"]
    assert "gizli-anahtar" not in failure["message"]
    assert failure["model"] == "gemini-2.5-flash"
