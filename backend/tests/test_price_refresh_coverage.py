"""Günlük fiyat taraması: mağazalar ayrı ilerler, süre dolunca durur, sıra tüm kitaplara gelir."""
import threading

import pytest

from app.services.pricing import price_pipeline


class FakeRepository:
    def __init__(self, urls=(), editions=(), books=()):
        self.urls, self.editions, self.books = urls, list(editions), list(books)
        self.saved, self.finished = [], None

    def create_pipeline_run(self, *_args): return {"id": "run"}
    def log_pipeline_event(self, *_args): return None
    def list_offer_urls(self, retailer_ids): return [u for r, u in self.urls if r in retailer_ids]
    def list_verified_editions(self, limit): return self.editions[:limit]
    def list_unpriced_books(self, limit): return self.books[:limit]
    def save_retail_offer(self, offer): self.saved.append(offer)
    def catalog_coverage(self): return {}

    def finish_pipeline_run(self, _run_id, status, report):
        self.finished = status
        return {"status": status, "report": report}


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    monkeypatch.setattr(price_pipeline.time, "sleep", lambda *_: None)
    monkeypatch.setattr(price_pipeline, "fetch_offer", lambda url: {"product_url": url, "isbn": "1"})
    monkeypatch.setattr(price_pipeline, "discover_offer", lambda *_: None)
    monkeypatch.setattr(price_pipeline, "discover_offer_for_book", lambda *_: None)


def test_books_that_were_not_found_do_not_block_the_rest(monkeypatch) -> None:
    tried = set()
    monkeypatch.setattr(price_pipeline, "discover_offer_for_book", lambda book, *_: tried.add(book["id"]))
    repository = FakeRepository(books=[{"id": str(n)} for n in range(30)])
    for _ in range(60):
        price_pipeline.run_price_refresh(repository, retailer_ids=["kitapsec"], discover_books=5)
    assert len(tried) == 30


def test_one_failing_store_does_not_stop_the_others(monkeypatch) -> None:
    def fetch(url):
        if "bozuk" in url:
            raise ValueError("ulaşılamadı")
        return {"product_url": url, "isbn": "1"}

    monkeypatch.setattr(price_pipeline, "fetch_offer", fetch)
    repository = FakeRepository(urls=[("kitapsec", "bozuk"), ("bkmkitap", "saglam")])
    result = price_pipeline.run_price_refresh(repository, retailer_ids=["kitapsec", "bkmkitap"])
    assert [offer["product_url"] for offer in repository.saved] == ["saglam"]
    assert result["status"] == "partial"
    assert result["report"]["refreshed"] == 1 and len(result["report"]["errors"]) == 1


def test_stores_are_visited_side_by_side(monkeypatch) -> None:
    together = threading.Barrier(2, timeout=5)

    def fetch(url):
        together.wait()  # Mağazalar sırayla gezilseydi burada zaman aşımına uğrardı.
        return {"product_url": url, "isbn": "1"}

    monkeypatch.setattr(price_pipeline, "fetch_offer", fetch)
    repository = FakeRepository(urls=[("kitapsec", "a"), ("bkmkitap", "b")])
    result = price_pipeline.run_price_refresh(repository, retailer_ids=["kitapsec", "bkmkitap"])
    assert result["report"]["refreshed"] == 2


def test_a_price_refreshed_in_this_run_is_not_searched_again(monkeypatch) -> None:
    searched = []
    monkeypatch.setattr(price_pipeline, "discover_offer", lambda edition, *_: searched.append(edition["isbn"]))
    repository = FakeRepository(urls=[("kitapsec", "a")], editions=[{"isbn": "1"}, {"isbn": "2"}])
    price_pipeline.run_price_refresh(repository, retailer_ids=["kitapsec"])
    assert searched == ["2"]


def test_time_budget_ends_the_run_cleanly() -> None:
    repository = FakeRepository(urls=[("kitapsec", "a")], books=[{"id": "x"}])
    result = price_pipeline.run_price_refresh(repository, retailer_ids=["kitapsec"], discover_books=1, max_minutes=0)
    assert repository.finished == "succeeded"
    assert result["report"]["refreshed"] == 0 and result["report"]["time_limited"] is True
