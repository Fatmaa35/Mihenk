import pytest

from app.services.pricing.retailer_discovery import extract_product_links, same_book
from app.services.pricing import retailer_discovery


def test_kitapsec_product_links_are_deduplicated_and_scoped() -> None:
    html = """
    <a href="https://www.kitapsec.com/Products/Book-123.html">A</a>
    <a href="https://www.kitapsec.com/Products/Book-123.html">A duplicate</a>
    <a href="https://www.kitapsec.com/Products/Category/">Category</a>
    <a href="https://evil.example/Products/Book-222.html">External</a>
    """
    assert extract_product_links(html, "https://www.kitapsec.com/Arama/index.php?a=x", "kitapsec") == [
        "https://www.kitapsec.com/Products/Book-123.html"
    ]


def test_kitapsepeti_only_reads_product_cards() -> None:
    html = """
    <div class="product-item"><a class="product-title" href="/roman-123">Roman</a><a class="brand-title" href="/yayinevi">Yayınevi</a></div>
    <nav><a href="/kampanya">Kampanya</a></nav>
    """
    assert extract_product_links(html, "https://www.kitapsepeti.com/arama?q=x", "kitapsepeti") == [
        "https://www.kitapsepeti.com/roman-123"
    ]


def test_title_and_author_must_both_support_retailer_match() -> None:
    book = {"title": "Kızıl Dosya", "author": "Arthur Conan Doyle"}
    assert same_book(book, {"canonical_title": "Kızıl Dosya - Sherlock Holmes", "author": "Sir Arthur Conan Doyle"})
    assert not same_book(book, {"canonical_title": "Kızıl Dosya", "author": "Başka Yazar"})
    assert not same_book(book, {"canonical_title": "Mavi Dosya", "author": "Arthur Conan Doyle"})


def test_dynamic_renderer_runs_only_after_empty_static_result(monkeypatch) -> None:
    class Response:
        text = "<html><body>static shell</body></html>"

        @staticmethod
        def raise_for_status() -> None:
            return None

    config = {**retailer_discovery.DISCOVERY["bkmkitap"], "browser_fallback": True}
    monkeypatch.setitem(retailer_discovery.DISCOVERY, "bkmkitap", config)
    monkeypatch.setattr(retailer_discovery, "_allowed_search", lambda *_: None)
    monkeypatch.setattr(retailer_discovery, "polite_delay", lambda *_: None)
    monkeypatch.setattr(retailer_discovery, "safe_get", lambda *_, **__: Response())
    dynamic = '<div class="product-item"><a class="product-title" href="https://bkmkitap.com/kitap-123">Kitap</a></div>'
    links = retailer_discovery.search_product_links("bkmkitap", "kitap", renderer=lambda *_: dynamic)
    assert links == ["https://www.bkmkitap.com/kitap-123"]


def test_kitapsec_search_uses_the_encoding_the_store_expects(monkeypatch) -> None:
    """Site Windows-1254 kullanıyor; UTF-8 gönderilen Türkçe harfler hiç sonuç vermiyordu."""
    asked = []

    class Response:
        text = ""

        @staticmethod
        def raise_for_status() -> None:
            return None

    monkeypatch.setattr(retailer_discovery, "_allowed_search", lambda *_: None)
    monkeypatch.setattr(retailer_discovery, "polite_delay", lambda *_: None)
    monkeypatch.setattr(retailer_discovery, "safe_get", lambda url, **_: asked.append(url) or Response())
    retailer_discovery.search_product_links("kitapsec", "Kürk Işığı")
    assert asked == ["https://www.kitapsec.com/Arama/index.php?a=K%FCrk+I%FE%FD%F0%FD"]


@pytest.mark.parametrize("retailer_id", ["bkmkitap", "kitapsepeti"])
def test_search_reads_the_classic_result_list(monkeypatch, retailer_id: str) -> None:
    asked = []

    class Response:
        text = """<div class="product-item"><a class="product-title" href="/kurk-mantolu-madonna">Kitap</a>
                  <a class="model-title" href="/sabahattin-ali">Yazar</a></div><a href="/cok-satanlar-12">Menü</a>"""

        @staticmethod
        def raise_for_status() -> None:
            return None

    monkeypatch.setattr(retailer_discovery, "_allowed_search", lambda *_: None)
    monkeypatch.setattr(retailer_discovery, "polite_delay", lambda *_: None)
    monkeypatch.setattr(retailer_discovery, "safe_get", lambda url, **_: asked.append(url) or Response())
    links = retailer_discovery.search_product_links(retailer_id, "madonna")
    assert asked == [f"https://www.{retailer_id}.com/arama?q=madonna&ai_search_result=0"]
    assert links == [f"https://www.{retailer_id}.com/kurk-mantolu-madonna"]


@pytest.mark.parametrize("title", [
    "Prestuplenie i Nakazanie Suç ve Ceza Rusça", "Suç ve Ceza (İngilizce)", "Suç ve Ceza Özeti", "Suç ve Ceza Çizgi Roman",
])
def test_foreign_language_or_derivative_editions_are_not_the_same_book(title: str) -> None:
    book = {"title": "Suç ve Ceza", "author": "Fyodor Dostoyevski"}
    assert not same_book(book, {"canonical_title": title, "author": "Fyodor Mihayloviç Dostoyevski"})
    assert same_book({**book, "title": title}, {"canonical_title": title, "author": "Fyodor Dostoyevski"})
