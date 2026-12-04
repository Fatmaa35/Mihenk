"""Arama dayanaklarının kaynak listesine çevrilmesi.

Gemini dayanakları aynı adresi birkaç kez verebilir ve başlığı boş
bırakabilir; arayüzde boş bağlantı kullanıcıya hiçbir şey anlatmaz.
"""
from app.services.ai.assistant_answer import AssistantAnswer, kaynaklari_cikar


class Web:
    def __init__(self, uri, title="", domain=""):
        self.uri, self.title, self.domain = uri, title, domain


class Chunk:
    def __init__(self, web):
        self.web = web


class Metadata:
    def __init__(self, chunks):
        self.grounding_chunks = chunks


class Candidate:
    def __init__(self, chunks):
        self.grounding_metadata = Metadata(chunks)


class Response:
    def __init__(self, chunks):
        self.candidates = [Candidate(chunks)]


def test_duplicate_sources_are_collapsed_and_titles_are_filled() -> None:
    response = Response([
        Chunk(Web("https://ornek.org/odul", "Resmî ödül sitesi", "ornek.org")),
        Chunk(Web("https://ornek.org/odul", "Resmî ödül sitesi", "ornek.org")),
        Chunk(Web("https://kutuphane.example/kayit")),
        Chunk(Web("")),
    ])
    kaynaklar = kaynaklari_cikar(response)
    assert [item["url"] for item in kaynaklar] == [
        "https://ornek.org/odul", "https://kutuphane.example/kayit",
    ]
    assert kaynaklar[1]["title"] == "kutuphane.example"
    assert kaynaklar[1]["domain"] == "kutuphane.example"


def test_response_without_grounding_yields_no_sources() -> None:
    class Bos:
        candidates = []

    assert kaynaklari_cikar(Bos()) == []


def test_answer_behaves_as_text_while_carrying_sources() -> None:
    answer = AssistantAnswer("Modernizm biçimi öne alır.", [{"title": "x", "url": "https://x"}])
    assert answer == "Modernizm biçimi öne alır."
    assert answer.startswith("Modernizm")
    assert answer.sources[0]["url"] == "https://x"
