import asyncio

from app.services.ai.assistant_answer import AssistantAnswer
from app.services.ai.chatbot import BookChatbot
from app.services.ai.gemini import GeminiUnavailable


class FakeExplainer:
    enabled = True

    def __init__(self) -> None:
        self.questions = []

    async def answer_book_question(self, question: str, **kwargs) -> str:
        self.questions.append(question)
        self.context = kwargs
        return "Novella, romandan daha kısa ve öyküden daha kapsamlı bir anlatı türüdür."


class FakeRecommender:
    books = []


PROFILE = {"read_books": [], "reading_books": [], "to_read_books": [], "favorite_books": []}
DASHBOARD = {
    "year": 2026, "goal": {"target_books": 12, "completed_books": 0, "progress_percent": 0},
    "total_pages_read": 0,
}


def test_general_literature_question_uses_bounded_provider() -> None:
    explainer = FakeExplainer()
    chatbot = BookChatbot(FakeRecommender(), explainer, "unused")
    response = asyncio.run(chatbot.reply("Roman ile novella arasındaki fark nedir?", PROFILE, DASHBOARD))
    assert response.intent == "general"
    assert "Novella" in response.answer
    assert explainer.questions == ["Roman ile novella arasındaki fark nedir?"]


def test_obvious_out_of_scope_question_is_refused_without_model_call() -> None:
    explainer = FakeExplainer()
    chatbot = BookChatbot(FakeRecommender(), explainer, "unused")
    response = asyncio.run(chatbot.reply("Bugün hava durumu nasıl?", PROFILE, DASHBOARD))
    assert response.intent == "out_of_scope"
    assert "kitap ve edebiyat" in response.answer
    assert explainer.questions == []


def test_active_view_context_and_history_reach_literary_assistant() -> None:
    explainer = FakeExplainer()
    chatbot = BookChatbot(FakeRecommender(), explainer, "unused")
    history = [{"role": "user", "content": "Bu sonuçları hatırla."}]
    context = {
        "view": "discover", "query": "gizem",
        "books": [{"position": 2, "id": "donusum", "title": "Dönüşüm", "author": "Kafka", "genre": "Roman"}],
    }
    asyncio.run(chatbot.reply(
        "Ekrandaki ikinci kitabın dili ağır mı?", PROFILE, DASHBOARD,
        history=history, active_view_context=context,
    ))
    assert explainer.context["history"] == history
    assert explainer.context["active_view_context"] == context


class DusenExplainer:
    """Sağlayıcıya ulaşılamayan hâli taklit eder."""

    enabled = True

    async def answer_book_question(self, question: str, **kwargs) -> str:
        raise GeminiUnavailable("ulaşılamadı")


class KataloglaOnerenRecommender:
    books = []

    def recommend(self, message, profile, limit, access_token=None):
        return "ozet", [{"book": {
            "id": "tutunamayanlar", "title": "Tutunamayanlar", "author": "Oğuz Atay",
            "genre": "roman", "cover_url": None,
        }}]


def test_literary_questions_are_not_captured_by_library_keywords() -> None:
    """'favori', 'hedef', 'okuyorum' geçen edebiyat soruları modele gitmeli."""
    for soru in (
        "Tolstoy'un favori yazarı kimdi?",
        "Hedef romanı kimin, hangi akıma bağlanır?",
        "Suç ve Ceza okuyorum, Raskolnikov'un cezası neyi simgeliyor?",
        "Kafka'nın Dava romanındaki mahkeme neyi anlatıyor?",
    ):
        explainer = FakeExplainer()
        chatbot = BookChatbot(KataloglaOnerenRecommender(), explainer, "unused")
        response = asyncio.run(chatbot.reply(soru, PROFILE, DASHBOARD))
        assert response.intent == "general", soru
        assert explainer.questions == [soru]


def test_own_library_questions_still_use_stored_data() -> None:
    explainer = FakeExplainer()
    chatbot = BookChatbot(KataloglaOnerenRecommender(), explainer, "unused")
    kitaplik = asyncio.run(chatbot.reply("Şu an ne okuyorum?", PROFILE, DASHBOARD))
    hedef = asyncio.run(chatbot.reply("Hedefim nasıl gidiyor?", PROFILE, DASHBOARD))
    assert (kitaplik.intent, hedef.intent) == ("library", "stats")
    assert explainer.questions == []


def test_unreachable_provider_answers_from_catalog_instead_of_dead_end() -> None:
    chatbot = BookChatbot(KataloglaOnerenRecommender(), DusenExplainer(), "unused")
    response = asyncio.run(chatbot.reply("Oğuz Atay'ın üslubu nasıldır?", PROFILE, DASHBOARD))
    assert response.intent == "general"
    assert "Tutunamayanlar" in response.answer
    assert [book.title for book in response.books] == ["Tutunamayanlar"]
<<<<<<< HEAD


class KaynakliExplainer:
    """Web'e bakıp kaynak döndüren sağlayıcıyı taklit eder."""

    enabled = True

    async def answer_book_question(self, question: str, **kwargs):
        return AssistantAnswer("Ödül 2026'da verildi.", [
            {"title": "Resmî ödül sitesi", "url": "https://ornek.org/odul", "domain": "ornek.org"},
        ])


def test_web_sources_reach_the_chat_response() -> None:
    chatbot = BookChatbot(KataloglaOnerenRecommender(), KaynakliExplainer(), "unused")
    response = asyncio.run(chatbot.reply("Bu yılın Booker ödülü kime gitti?", PROFILE, DASHBOARD))
    assert [source.url for source in response.sources] == ["https://ornek.org/odul"]
    assert response.sources[0].title == "Resmî ödül sitesi"


def test_answer_without_web_search_reports_no_sources() -> None:
    """Kaynak listesi uydurulmaz: model web'e bakmadıysa liste boş kalır."""
    chatbot = BookChatbot(KataloglaOnerenRecommender(), FakeExplainer(), "unused")
    response = asyncio.run(chatbot.reply("Novella nedir?", PROFILE, DASHBOARD))
    assert response.sources == []
=======
>>>>>>> origin/main
