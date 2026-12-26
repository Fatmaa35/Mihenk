import re

from app.schemas import ChatResponse
from app.services.ai import quote_lookup
from app.services.ai.assistant_actions import pending_action
from app.services.ai.assistant_prompt import names_book
from app.services.ai.gemini import (
    GeminiExplainer, GeminiUnavailable, GeminiYanitUretilemedi,
)


LIBRARY_SHELVES = (
    ("reading_books", "Okuyorsun"), ("to_read_books", "Okuyacaksın"),
    ("read_books", "Okudun"), ("abandoned_books", "Bıraktın"),
)


class BookChatbot:
    """Küçük sohbet yüzeyi; güvenilir katalog ve profil verisini kullanır."""

    SUGGESTIONS = [
        "Bana bir kitap öner",
        "Şu an ne okuyorum?",
        "Yıllık hedefim nasıl gidiyor?",
    ]
    GENERAL_SUGGESTIONS = [
        "Bu yazarın öne çıkan eserleri neler?",
        "Bu akımın temel özellikleri neler?",
        "Benzer bir kitap öner",
    ]
    RECOMMENDATION_SIGNALS = (
        "öner", "tavsiye", "ne okuyayım", "benzer kitap", "okumalıyım",
        "kitap bul", "roman bul", "öykü bul",
    )
    # Kapsam dışı işaretler uzun ve açık tutulur. Tek kelimelik yasaklar
    # edebiyatı kesiyordu: "dava" Kafka'nın romanı, "ilaç" bir deneme konusu,
    # "programlama" bir kitap türü olabilir. Kısa kelime yerine ancak kitapla
    # ilgisi kalmayan kalıplar reddedilir; kalanını modelin kendi kapsam
    # kuralları eler.
    OUT_OF_SCOPE_SIGNALS = (
        "hava durumu", "maç sonucu", "borsa", "kripto", "yatırım tavsiyesi",
        "hastalığım ne", "hangi ilacı", "ilaç dozu", "teşhis koy",
        "hukuki tavsiye", "davamı", "kod yaz", "yemek tarifi",
        "seçim sonucu", "kime oy ver",
    )
    # Kitaplık ve istatistik dalları yalnızca kişi kendi rafını sorduğunda
    # açılır. Eskiden "favori" ya da "hedef" geçen her soru buraya düşüyordu:
    # "Tolstoy'un favori yazarı kimdi?" kitaplık listesiyle yanıtlanıyordu.
    LIBRARY_SIGNALS = (
        "kitaplığım", "kitaplığımda", "rafım", "rafımda", "raflarım",
        "şu an ne okuyorum", "ne okuyorum", "neler okuyorum", "okuduğum kitaplar",
        "favorilerim", "favorilerimi", "favori kitaplarım", "favorilerimde",
    )
    STATS_SIGNALS = (
        "hedefim", "hedefime", "istatistiklerim", "istatistiğim",
        "kaç kitap okudum", "kaç sayfa okudum", "okuma serim", "güncel serim",
    )

    def __init__(self, recommender, explainer: GeminiExplainer, fallback_model: str) -> None:
        self.recommender = recommender
        self.explainer = explainer
        self.fallback_model = fallback_model

    async def reply(
        self, message: str, profile: dict, dashboard: dict,
        access_token: str | None = None, history: list[dict] | None = None,
        active_view_context: dict | None = None,
        recent_books: list[dict] | None = None,
        quotes: list[dict] | None = None,
    ) -> ChatResponse:
        normalized = message.strip().casefold()
        if self._contains(normalized, "merhaba", "selam", "yardım", "neler yapabilirsin"):
            return ChatResponse(
                intent="help",
                answer=(
                    "Merhaba! Kitaplar, yazarlar, edebî türler ve okuma yöntemleri hakkında "
                    "sorularını yanıtlayabilir; geçmişine göre kitap önerebilir ve hedefini özetleyebilirim."
                ),
                suggestions=self.SUGGESTIONS,
            )

        if self._contains(normalized, *self.OUT_OF_SCOPE_SIGNALS):
            return self._out_of_scope()

        # Sözün kaynağı, kullanıcının kendi kayıtlarından kesin olarak
        # bulunabiliyorsa modele hiç sorulmaz: orada kitap ve sayfa zaten yazılı.
        if quote_lookup.kaynak_soruluyor(message):
            eslesme = quote_lookup.alintiyi_bul(message, quotes)
            if eslesme:
                return ChatResponse(
                    intent="quote_source",
                    answer=quote_lookup.cevap_metni(eslesme),
                    suggestions=["Bu kitaptan başka alıntılarım var mı?",
                                 "Bu kitabı anlat", "Benzer bir kitap öner"],
                )

        # Eylem, hem ekrandaki kitaplara hem asistanın konuşmada gösterdiklerine
        # uygulanabilir; yoksa asistan kendi önerdiği kitabı rafa ekleyemez.
        # Raflardaki kitaplar da adıyla anılınca hedef olur.
        shelved = [book for key, _ in LIBRARY_SHELVES for book in profile.get(key) or []]
        action = pending_action(message, active_view_context, recent_books, shelved)
        if action and action["action_type"] == "set_price_alert" and action["_book"].get("is_custom"):
            return ChatResponse(
                intent="library",
                answer=(f"“{action['book_title']}” kendi eklediğin bir kitap. Fiyat alarmı yalnızca katalogdaki "
                        "kitaplar için kurulabiliyor; güncel mağaza fiyatlarını kitabın sayfasında görebilirsin."),
                suggestions=self.SUGGESTIONS,
            )
        if action:
            return ChatResponse(
                intent="action", answer=action["confirmation"], pending_action=action,
                books=self._chat_books([action.pop("_book")]),
                suggestions=["Onayla", "Vazgeç"],
            )

        # Belirli bir kitabı soran kişiye raf listesi değil, kitabın yanıtı gerekir.
        if self._contains(normalized, *self.LIBRARY_SIGNALS) and not self._names_library_book(message, profile):
            reading = profile["reading_books"]
            favorites = profile["favorite_books"]
            if "favori" in normalized:
                books = favorites[:3]
                answer = self._book_list_answer("Favorilerindeki kitaplar", books)
            elif "okuyorum" not in normalized:
                books, answer = self._library_overview(profile)
            else:
                books = reading[:3]
                answer = self._book_list_answer("Şu an okuduğun kitaplar", books)
                if books:
                    progress = [
                        f"{book['title']} %{book.get('progress_percent', 0):g}"
                        for book in books if book.get("total_pages")
                    ]
                    if progress:
                        answer += " İlerleme: " + ", ".join(progress) + "."
            return ChatResponse(
                intent="library", answer=answer, books=self._chat_books(books),
                suggestions=["Favorilerimi göster", "Hedefim nasıl gidiyor?", "Yeni bir kitap öner"],
            )

        if self._contains(normalized, *self.STATS_SIGNALS):
            goal = dashboard["goal"]
            answer = (
                f"{dashboard['year']} hedefin {goal['target_books']} kitap. "
                f"Şimdiye kadar {goal['completed_books']} kitap tamamladın; "
                f"hedefin %{goal['progress_percent']:g} seviyesinde. "
                f"Kaydedilen toplam okuma {dashboard['total_pages_read']} sayfa."
            )
            return ChatResponse(
                intent="stats", answer=answer,
                suggestions=["Şu an ne okuyorum?", "Bana kısa bir roman öner", "Favorilerimi göster"],
            )

        if not self._contains(normalized, *self.RECOMMENDATION_SIGNALS):
            return await self._general_answer(
                message, profile, history or [], active_view_context, access_token
            )

        summary, candidates = self.recommender.recommend(
            message, profile, 3, access_token=access_token,
        )
        try:
            explained = await self.explainer.explain(profile, message, summary, candidates)
        except GeminiUnavailable:
            explained = await GeminiExplainer("", self.fallback_model, False).explain(
                profile, message, summary, candidates
            )
        candidate_books = [item["book"] for item in candidates]
        if explained.recommended_books:
            details = " ".join(
                f"{index}. {book.book_title}: {book.reasoning}"
                for index, book in enumerate(explained.recommended_books, start=1)
            )
            answer = f"{explained.character_analysis_summary} {details}"
        else:
            answer = explained.character_analysis_summary
        return ChatResponse(
            intent="recommendation", answer=answer,
            books=self._chat_books(candidate_books),
            suggestions=["Daha gizemli olsun", "Daha kısa kitaplar öner", "Okuma hedefimi göster"],
        )

    async def _general_answer(
        self, message: str, profile: dict, history: list[dict],
        active_view_context: dict | None, access_token: str | None = None,
    ) -> ChatResponse:
        answer_method = getattr(self.explainer, "answer_book_question", None)
        if callable(answer_method):
            try:
                answer = await answer_method(
                    message, profile=profile, history=history,
                    active_view_context=active_view_context,
                )
                return ChatResponse(
                    intent="general", answer=answer,
                    # Kaynaklar yalnızca modelin gerçekten baktığı adreslerdir;
                    # listeyi arayüz olduğu gibi gösterir.
                    sources=getattr(answer, "sources", []) or [],
                    suggestions=self.GENERAL_SUGGESTIONS,
                )
            except GeminiYanitUretilemedi as error:
                # Sağlayıcıya ulaşıldı ama model yanıt üretmedi. Şiir ya da
                # uzun alıntı yapıştırıldığında olan budur. "Ulaşamıyorum"
                # demek burada yanlış: sorun bağlantı değil, metnin kendisi.
                return self._uretilemedi_yaniti(error, message, profile, access_token)
            except GeminiUnavailable:
                pass
        # Model susarsa soru boş dönmez: katalogda konuya en yakın kayıtlar
        # gösterilir. Eski davranış yalnızca "ulaşamıyorum" diyordu.
        return self._catalog_answer(message, profile, access_token)

    def _uretilemedi_yaniti(
        self, error: GeminiYanitUretilemedi, message: str, profile: dict,
        access_token: str | None,
    ) -> ChatResponse:
        metinler = {
            "RECITATION": (
                "Bu metni birebir aktaramıyorum; telif korumalı bir eserin parçası "
                "olabilir. Ama kendi cümlelerimle yardımcı olabilirim: sözün hangi "
                "esere ait olduğunu, yazarını, hangi bağlamda geçtiğini ve ne "
                "anlattığını sorarsan onları yanıtlarım."
            ),
            "SAFETY": (
                "Bu metni yanıtlayamadım; güvenlik süzgecine takıldı. Soruyu daha "
                "kısa tutarak ya da metnin tamamını yapıştırmadan sorarsan "
                "deneyebilirim."
            ),
            "MAX_TOKENS": (
                "Yanıt uzunluk sınırına takıldı. Soruyu daraltırsan ya da metni "
                "bölerek sorarsan tamamını yanıtlayabilirim."
            ),
        }
        varsayilan = (
            "Bu soruya yanıt üretemedim. Metnin tamamını yapıştırmak yerine birkaç "
            "satırını verip ne öğrenmek istediğini yazarsan yeniden deneyebilirim."
        )
        yanit = self._catalog_answer(message, profile, access_token)
        return ChatResponse(
            intent="general", answer=metinler.get(error.sebep, varsayilan),
            books=yanit.books, suggestions=self.GENERAL_SUGGESTIONS,
        )

    def _catalog_answer(
        self, message: str, profile: dict, access_token: str | None,
    ) -> ChatResponse:
        try:
            _, candidates = self.recommender.recommend(
                message, profile, 3, access_token=access_token,
            )
        except Exception:
            candidates = []
        books = [item["book"] for item in candidates]
        if books:
            answer = (
                "Edebiyat danışmanına şu anda ulaşamıyorum, bu yüzden kendi bilgimle "
                "yorum yapmak yerine katalogdan konuya en yakın kayıtları getirdim: "
                + ", ".join(f"{book['title']} ({book['author']})" for book in books)
                + ". Sorunu birazdan yeniden sorarsan ayrıntılı yanıtlayabilirim."
            )
        else:
            answer = (
                "Edebiyat danışmanına şu anda ulaşamıyorum ve katalogda bu soruya yakın "
                "bir kayıt da bulamadım. Biraz sonra tekrar denersen yanıtlayabilirim; "
                "dilersen kitaplığını ya da okuma hedefini birlikte gözden geçirebiliriz."
            )
        return ChatResponse(
            intent="general", answer=answer, books=self._chat_books(books),
            suggestions=self.GENERAL_SUGGESTIONS,
        )

    @staticmethod
    def _out_of_scope() -> ChatResponse:
        return ChatResponse(
            intent="out_of_scope",
            answer=(
                "Ben kitap ve edebiyat alanında yardımcı olan bir danışmanım. Bu konu kapsamımın "
                "dışında; istersen bir eser, yazar, edebî kavram veya okuma önerisi konuşabiliriz."
            ),
            suggestions=["Bir edebî türü açıkla", "Bir yazar hakkında konuşalım", "Bana kitap öner"],
        )

    @staticmethod
    def _contains(text: str, *signals: str) -> bool:
        return any(signal in text for signal in signals)

    @staticmethod
    def _names_library_book(message: str, profile: dict) -> bool:
        return any(names_book(message, book.get("title"))
                   for key, _ in LIBRARY_SHELVES for book in profile.get(key) or [])

    @staticmethod
    def _library_overview(profile: dict) -> tuple[list[dict], str]:
        """Bütün rafların kısa dökümü; kişinin kendi eklediği kitaplar da raflarındadır."""
        shelves = [(label, profile.get(key) or []) for key, label in LIBRARY_SHELVES]
        total = sum(len(books) for _, books in shelves)
        if not total:
            return [], "Kitaplığında henüz kitap yok. Keşfet'ten bir kitap seçebilir ya da kendin ekleyebilirsin."
        lines = []
        for label, books in shelves:
            if books:
                extra = f" ve {len(books) - 3} kitap daha" if len(books) > 3 else ""
                lines.append(f"{label}: " + ", ".join(book["title"] for book in books[:3]) + extra + ".")
        first = next(books for _, books in shelves if books)
        return first[:3], f"Kitaplığında {total} kitap var. " + " ".join(lines)

    @staticmethod
    def _book_list_answer(label: str, books: list[dict]) -> str:
        if not books:
            return f"{label} arasında henüz bir kayıt yok. Kitaplığından kolayca ekleyebilirsin."
        return f"{label}: " + ", ".join(book["title"] for book in books) + "."

    @staticmethod
    def _chat_books(books: list[dict]) -> list[dict]:
        return [{
            "id": book["id"], "title": book["title"], "author": book["author"],
            "genre": book["genre"], "cover_url": book.get("cover_url"),
        } for book in books]
