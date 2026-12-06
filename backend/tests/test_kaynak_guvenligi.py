"""Kaynak adresleri güvenilmez girdidir.

Asistanın gösterdiği kaynaklar modelin çıktısından geliyor ve arayüzde
tıklanabilir bağlantı olarak çiziliyor. javascript: ya da data: bir adres,
kullanıcı tıkladığında sayfanın kendi kökeninde çalışırdı.
"""
import pytest
from pydantic import ValidationError

from app.schemas import ChatSource
from app.services.ai.assistant_answer import kaynaklari_cikar


class Web:
    def __init__(self, uri, title="", domain=""):
        self.uri, self.title, self.domain = uri, title, domain


class Chunk:
    def __init__(self, web):
        self.web = web


class Response:
    def __init__(self, uriler):
        self.prompt_feedback = None
        self.candidates = [type("C", (), {
            "grounding_metadata": type("M", (), {
                "grounding_chunks": [Chunk(Web(uri)) for uri in uriler]})()})()]


@pytest.mark.parametrize("adres", [
    "javascript:alert(document.cookie)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "not-a-url",
])
def test_extraction_drops_links_that_are_not_navigable(adres: str) -> None:
    assert kaynaklari_cikar(Response([adres])) == []


def test_extraction_keeps_real_web_links() -> None:
    kaynaklar = kaynaklari_cikar(Response(["https://ornek.org/odul", "http://kutuphane.example/kayit"]))
    assert [item["url"] for item in kaynaklar] == [
        "https://ornek.org/odul", "http://kutuphane.example/kayit",
    ]


@pytest.mark.parametrize("adres", ["javascript:alert(1)", "data:text/html,x", "", "ftp://a/b"])
def test_schema_refuses_the_same_links(adres: str) -> None:
    """Şema ikinci savunma hattı: eski kayıtlar çıkarma adımını atlıyor."""
    with pytest.raises(ValidationError):
        ChatSource(title="t", url=adres)


def test_schema_accepts_a_normal_link() -> None:
    assert ChatSource(title="t", url=" https://ornek.org/x ").url == "https://ornek.org/x"
