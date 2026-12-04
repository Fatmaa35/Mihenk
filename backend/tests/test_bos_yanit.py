"""Model yanıt üretmediğinde kullanıcıya doğru şey söylenmeli.

Şiir ya da uzun alıntı yapıştırıldığında Gemini metni tekrar etmeyi
reddediyor ve elimize boş yanıt kalıyordu. Kod bunu "sağlayıcıya
ulaşılamadı" sayıp bağlantı hatası gibi gösteriyordu; oysa sağlayıcıya
ulaşılmıştı ve söylenecek doğru şey başkaydı.
"""
import asyncio

import pytest

from app.schemas import ChatResponse
from app.services.ai.chatbot import BookChatbot
from app.services.ai.gemini import (
    GeminiExplainer, GeminiUnavailable, GeminiYanitUretilemedi,
)
from tests.test_chatbot import DASHBOARD, PROFILE, KataloglaOnerenRecommender


class BosYanit:
    """Metin üretmeden dönen Gemini yanıtı."""

    text = ""

    def __init__(self, sebep: str) -> None:
        self.candidates = [type("C", (), {"finish_reason": sebep})()]
        self.prompt_feedback = None


def _models(monkeypatch, davranis):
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


def test_recitation_block_is_retried_without_repeating_the_text(monkeypatch) -> None:
    """Metni tekrar etmemesi söylendiğinde aynı soru yanıtlanabiliyor."""
    explainer = GeminiExplainer("k", "gemini-3.5-flash-lite", True, web_search=False)

    def davranis(sira, kwargs):
        if "birebir tekrar etme" in kwargs["contents"]:
            return type("Y", (), {"text": "Bu dize Orhan Veli'nin.",
                                  "candidates": [], "usage_metadata": None})()
        return BosYanit("RECITATION")

    models = _models(monkeypatch, davranis)
    answer = asyncio.run(explainer.answer_book_question("şiir metni"))
    assert answer == "Bu dize Orhan Veli'nin."
    assert len(models.cagrilar) == 2


def test_persistent_refusal_raises_the_explaining_error(monkeypatch) -> None:
    explainer = GeminiExplainer("k", "gemini-3.5-flash-lite", True, web_search=False)
    _models(monkeypatch, lambda sira, kwargs: BosYanit("RECITATION"))
    with pytest.raises(GeminiYanitUretilemedi) as hata:
        asyncio.run(explainer.answer_book_question("şiir metni"))
    assert hata.value.sebep == "RECITATION"


class ReddedenExplainer:
    enabled = True
    provider = "reddeden"
    model = "test"

    def __init__(self, sebep: str) -> None:
        self.sebep = sebep

    async def answer_book_question(self, question: str, **kwargs):
        raise GeminiYanitUretilemedi(self.sebep)


class UlasilamayanExplainer:
    enabled = True
    provider = "ulasilamayan"
    model = "test"

    async def answer_book_question(self, question: str, **kwargs):
        raise GeminiUnavailable("ulaşılamadı")


@pytest.mark.parametrize("sebep,beklenen", [
    ("RECITATION", "telif"),
    ("SAFETY", "güvenlik süzgecine"),
    ("MAX_TOKENS", "uzunluk sınırına"),
    ("BOS_YANIT", "yanıt üretemedim"),
])
def test_user_is_told_the_real_reason_not_a_connection_error(sebep, beklenen) -> None:
    chatbot = BookChatbot(KataloglaOnerenRecommender(), ReddedenExplainer(sebep), "unused")
    response = asyncio.run(chatbot.reply("Bu şiir kime ait?", PROFILE, DASHBOARD))
    assert isinstance(response, ChatResponse)
    assert beklenen in response.answer
    assert "ulaşamıyorum" not in response.answer


def test_unreachable_provider_still_says_it_is_unreachable() -> None:
    """Gerçek bağlantı hatası eski davranışını korumalı."""
    chatbot = BookChatbot(KataloglaOnerenRecommender(), UlasilamayanExplainer(), "unused")
    response = asyncio.run(chatbot.reply("Modernizm nedir?", PROFILE, DASHBOARD))
    assert "ulaşamıyorum" in response.answer


def test_chain_reports_the_refusal_reason_after_every_provider_fails() -> None:
    from app.services.ai.explainer_chain import ExplainerChain

    zincir = ExplainerChain([ReddedenExplainer("RECITATION"), UlasilamayanExplainer()])
    with pytest.raises(GeminiYanitUretilemedi) as hata:
        asyncio.run(zincir.answer_book_question("şiir"))
    assert hata.value.sebep == "RECITATION"
