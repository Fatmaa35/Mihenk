import asyncio
import json
import logging
from time import perf_counter
from typing import Callable

from app.schemas import CharacterRecommendationResponse
from app.services.ai.assistant_answer import AssistantAnswer, kaynaklari_cikar
from app.services.ai.assistant_prompt import ASSISTANT_SYSTEM_PROMPT, build_assistant_context
from app.services.ai.llm_profiles import ASSISTANT_PROFILE, MATCHER_PROFILE
from app.services.ai.prompts import SYSTEM_PROMPT, build_prompt


AI_MATCH_WEIGHT = 0.80
CATALOG_MATCH_WEIGHT = 0.20


class GeminiUnavailable(RuntimeError):
    """Gemini çağrısı yapılamadığında temel öneri akışının kullanacağı hata."""


class GeminiBosYanit(RuntimeError):
    """Çağrı başarılı oldu ama model metin üretmedi; iç deneme döngüsü kullanır."""


class GeminiYanitUretilemedi(GeminiUnavailable):
    """Sağlayıcıya ulaşıldı, model yanıt üretmeyi reddetti.

    `GeminiUnavailable`'ın alt sınıfı olması bilinçli: yedek sağlayıcıya geçiş
    ve katalog yanıtı gibi mevcut kurtarma yolları çalışmaya devam etsin. Fark,
    kullanıcıya söylenen şeyde: burada sağlayıcıya ulaşılmıştır, bu yüzden
    "ulaşamıyorum" demek yanlış olur.
    """

    def __init__(self, sebep: str = "") -> None:
        super().__init__(sebep or "Model yanıt üretmedi.")
        self.sebep = sebep


#: Telif nedeniyle reddedilen istek çoğu kez metin tekrar edilmeden yanıtlanır.
TEKRARSIZ_YONERGE = (
    "\n\nÖNEMLİ: Yukarıdaki metni, şiiri ya da alıntıyı birebir tekrar etme."
    " Yalnızca kaynağını, yazarını ve yorumunu kendi cümlelerinle anlat;"
    " gerekirse en fazla birkaç kelimelik kısa bir parça kullanabilirsin."
)


def _bitis_sebebi(response) -> str:
    """Boş yanıtın sebebini Gemini'nin bitiş koduna bakarak adlandırır."""
    engel = getattr(getattr(response, "prompt_feedback", None), "block_reason", None)
    if engel:
        return str(getattr(engel, "name", engel))
    for candidate in getattr(response, "candidates", None) or []:
        sebep = getattr(candidate, "finish_reason", None)
        if sebep:
            return str(getattr(sebep, "name", sebep))
    return "BOS_YANIT"


class GeminiExplainer:
    """LLM yalnızca önceden seçilmiş adayların açıklamasını üretir."""

    def __init__(
        self, api_key: str, model: str, enabled: bool,
        usage_sink: Callable[[dict], None] | None = None,
        input_cost_per_million: float = 0,
        output_cost_per_million: float = 0,
        web_search: bool = False,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.enabled = enabled and bool(api_key)
        self.provider = "gemini"
        self.web_search = web_search
        self.usage_sink = usage_sink
        self.input_cost_per_million = input_cost_per_million
        self.output_cost_per_million = output_cost_per_million

    def _record_usage(
        self, operation: str, started: float, success: bool,
        prompt_tokens: int = 0, output_tokens: int = 0,
        failure: dict | None = None,
    ) -> None:
        if not self.usage_sink:
            return
        estimated_cost_usd = (
            prompt_tokens * self.input_cost_per_million
            + output_tokens * self.output_cost_per_million
        ) / 1_000_000
        try:
            self.usage_sink({
                **({"failure": failure} if failure else {}),
                "provider": self.provider,
                "model": self.model,
                "operation": operation,
                "success": success,
                "latency_ms": round((perf_counter() - started) * 1000, 2),
                "prompt_tokens": int(prompt_tokens or 0),
                "output_tokens": int(output_tokens or 0),
                "estimated_cost_usd": round(estimated_cost_usd, 8),
            })
        except Exception:
            # Telemetri arızası çalışan bir model yanıtını kullanıcı için bozmamalı.
            return

    def _record_failure(self, operation: str, started: float, error: Exception,
                        **ayrinti) -> None:
        """Hatanın sebebini kaydeder; anahtar değeri asla metne girmez.

        Gemini yolunda yalnızca "başarısız" bilgisi tutuluyordu. Üretimde
        asistan susunca sebebi görünmüyordu: kota mı, model adı mı, arama
        aracının reddi mi, hiçbiri ayırt edilemiyordu.
        """
        mesaj = str(error)[:300]
        if self.api_key:
            mesaj = mesaj.replace(self.api_key, "***")
        failure = {
            "type": type(error).__name__,
            "status": getattr(error, "code", None) or getattr(error, "status_code", None),
            "message": mesaj,
            "model": self.model,
            "web_search": self.web_search,
            "api_key_configured": bool(self.api_key),
            **ayrinti,
        }
        logging.getLogger(__name__).warning("gemini_request_failed %s", json.dumps(failure, ensure_ascii=False))
        self._record_usage(operation, started, False, failure=failure)

    @staticmethod
    def _gemini_tokens(response) -> tuple[int, int]:
        usage = getattr(response, "usage_metadata", None)
        return (
            int(getattr(usage, "prompt_token_count", 0) or 0),
            int(getattr(usage, "candidates_token_count", 0) or 0),
        )

    async def explain(self, profile: dict, character_description: str, summary: str, candidates: list[dict], output_limit: int | None = None) -> CharacterRecommendationResponse:
        fallback = self._fallback(summary, candidates)
        if not self.enabled:
            if output_limit:
                fallback.recommended_books = fallback.recommended_books[:output_limit]
            return fallback

        return await asyncio.to_thread(
            self._explain_sync, profile, character_description, fallback, candidates, output_limit
        )

    def _explain_sync(
        self, profile: dict, character_description: str,
        fallback: CharacterRecommendationResponse, candidates: list[dict], output_limit: int | None = None,
    ) -> CharacterRecommendationResponse:

        from google import genai
        from google.genai import types

        started = perf_counter()
        try:
            client = genai.Client(api_key=self.api_key)
            response = client.models.generate_content(
                model=self.model,
                contents=build_prompt(profile, character_description, candidates, output_limit),
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_PROMPT,
                    temperature=MATCHER_PROFILE.temperature,
                    response_mime_type="application/json",
                    response_schema=CharacterRecommendationResponse,
                ),
            )
            parsed = CharacterRecommendationResponse.model_validate_json(response.text)
            result = self._guard(parsed, fallback, profile, output_limit)
            self._record_usage("recommendation", started, True, *self._gemini_tokens(response))
            return result
        except Exception as error:
            self._record_failure("recommendation", started, error)
            raise GeminiUnavailable("Gemini açıklama katmanına ulaşılamadı.") from error

    async def answer_book_question(
        self, question: str, profile: dict | None = None,
        history: list[dict] | None = None, active_view_context: dict | None = None,
    ) -> str:
        if not self.enabled:
            raise GeminiUnavailable("Gemini edebiyat danışmanı kapalı.")
        return await asyncio.to_thread(
            self._answer_sync, question, profile or {}, history or [], active_view_context
        )

    def _answer_sync(
        self, question: str, profile: dict, history: list[dict],
        active_view_context: dict | None,
    ) -> str:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=self.api_key)
        transcript = "\n".join(
            f"{item['role']}: {item['content']}"
            for item in history[-ASSISTANT_PROFILE.max_history_messages:]
        )
        contents = (
            build_assistant_context(profile, active_view_context, question)
            + (f"\nSON KONUŞMA:\n{transcript}" if transcript else "")
            + f"\nKULLANICI SORUSU:\n{question}"
        )
        # Üç ayrı başarısızlık biçimi var ve ikisi "ulaşılamadı" değil:
        #   1. Çağrı reddedilir (arama izni yok, model yok, kota) -> hata fırlar.
        #   2. Çağrı başarılı ama metin boş gelir. Şiir ya da uzun alıntı
        #      yapıştırıldığında model metni tekrar etmeyi reddeder
        #      (finish_reason RECITATION) ve elimize boş yanıt kalır.
        #   3. Yanıt uzunluk sınırına takılır (MAX_TOKENS).
        # Eskiden üçü de "edebiyat danışmanına ulaşılamadı" oluyordu; oysa
        # 2 ve 3'te sağlayıcıya ulaşılmıştı, söylenecek doğru şey başkaydı.
        denemeler: list[tuple[bool, str]] = []
        if self.web_search:
            denemeler.append((True, ""))
        denemeler.append((False, ""))
        # Metni tekrar etmemesi söylenirse aynı soru çoğu kez yanıtlanabiliyor.
        denemeler.append((False, TEKRARSIZ_YONERGE))

        son_hata: Exception | None = None
        son_sebep = ""
        for arama_acik, ek_yonerge in denemeler:
            started = perf_counter()
            try:
                response = client.models.generate_content(
                    model=self.model,
                    contents=contents + ek_yonerge,
                    config=types.GenerateContentConfig(
                        system_instruction=ASSISTANT_SYSTEM_PROMPT,
                        temperature=ASSISTANT_PROFILE.temperature,
                        tools=(
                            [types.Tool(google_search=types.GoogleSearch())]
                            if arama_acik else None
                        ),
                    ),
                )
                answer = (response.text or "").strip()
                if not answer:
                    son_sebep = _bitis_sebebi(response)
                    raise GeminiBosYanit(son_sebep)
                self._record_usage("chat", started, True, *self._gemini_tokens(response))
                return AssistantAnswer(answer[:8_000], kaynaklari_cikar(response))
            except Exception as error:
                son_hata = error
                self._record_failure("chat", started, error, search_attempt=arama_acik,
                                     finish_reason=son_sebep or None,
                                     retry_without_quote=bool(ek_yonerge))
        if isinstance(son_hata, GeminiBosYanit):
            raise GeminiYanitUretilemedi(son_sebep) from son_hata
        raise GeminiUnavailable("Gemini edebiyat danışmanına ulaşılamadı.") from son_hata

    @staticmethod
    def _fallback(summary: str, candidates: list[dict]) -> CharacterRecommendationResponse:
        return CharacterRecommendationResponse(
            character_analysis_summary=summary,
            recommended_books=[{
                "book_title": item["book"]["title"],
                "author": item["book"]["author"],
                "match_score": item["match_score"],
                "reasoning": f"{item['book']['description']} Karakter uyumu %{item['character_score'] * 100:.0f}, okuma geçmişi uyumu %{item['history_score'] * 100:.0f} olarak hesaplandı."
                    + (" Zaten okuma listenizde var!" if item["already_in_watchlist"] else ""),
                "genre": item["book"]["genre"],
                "already_in_watchlist": item["already_in_watchlist"],
                "score_breakdown": item["score_breakdown"],
            } for item in candidates],
        )

    @staticmethod
    def _guard(
        parsed: CharacterRecommendationResponse,
        trusted: CharacterRecommendationResponse,
        profile: dict | None = None,
        output_limit: int | None = None,
    ) -> CharacterRecommendationResponse:
        """Katalog verisini korur; nihai skorda Gemma 4'e %80 ağırlık verir."""
        assessments = {book.book_title.casefold(): book for book in parsed.recommended_books}
        for book in trusted.recommended_books:
            assessment = assessments.get(book.book_title.casefold())
            catalog_score = book.match_score
            book.score_breakdown.catalog_score = catalog_score
            if assessment:
                book.reasoning = assessment.reasoning
                book.score_breakdown.ai_score = assessment.match_score
                book.score_breakdown.ai_weight = AI_MATCH_WEIGHT
                book.score_breakdown.catalog_weight = CATALOG_MATCH_WEIGHT
                book.match_score = round(
                    AI_MATCH_WEIGHT * assessment.match_score
                    + CATALOG_MATCH_WEIGHT * catalog_score,
                    4,
                )
        if parsed.character_analysis_summary.strip():
            trusted.character_analysis_summary = parsed.character_analysis_summary
        trusted.recommended_books.sort(
            key=lambda book: (-book.match_score, -int(book.already_in_watchlist), book.book_title)
        )
        if output_limit:
            trusted.recommended_books = trusted.recommended_books[:output_limit]
        excluded = {book.book_title.casefold() for book in trusted.recommended_books}
        if profile:
            for shelf in ("read_books", "reading_books", "to_read_books", "favorite_books"):
                excluded.update(
                    book["title"].casefold()
                    for book in profile.get(shelf, []) if book.get("title")
                )
        discoveries = []
        for book in parsed.ai_discoveries:
            normalized = book.book_title.strip().casefold()
            if not normalized or normalized in excluded:
                continue
            excluded.add(normalized)
            discoveries.append(book)
            if len(discoveries) == 4:
                break
        trusted.ai_discoveries = discoveries
        return trusted
