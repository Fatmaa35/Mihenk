from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from app.database import Repository
from app.services.pricing import price_pipeline
from app.services.pricing.price_forecasting import forecast_prices, price_intelligence


def history(days: int = 20) -> list[dict]:
    start = datetime(2026, 7, 1, tzinfo=timezone.utc)
    return [{
        "price_minor": 20000 - index * 170 + (index % 3) * 90,
        "stock_status": "in_stock",
        "observed_at": (start + timedelta(days=index)).isoformat(),
    } for index in range(days)]


def test_forecast_has_15_days_confidence_bounds_and_explanation() -> None:
    forecasts = forecast_prices(history())
    signal = price_intelligence(history())
    assert len(forecasts) == 15
    assert all(row["lower_price_minor"] <= row["predicted_price_minor"] <= row["upper_price_minor"] for row in forecasts)
    assert all(0 <= row["drop_probability"] <= 1 for row in forecasts)
    assert forecasts[0]["model_version"] == "mihenk-price-v1"
    assert signal["status"] == "ready"
    assert signal["windows"]["30"]["sample_days"] == 20


def test_pipeline_runs_are_idempotent_and_logs_are_queryable(tmp_path: Path) -> None:
    repository = Repository(tmp_path / "pipeline.db")
    first = repository.create_pipeline_run("daily:2026-08-14", "price_refresh", "n8n", "scheduled")
    duplicate = repository.create_pipeline_run("daily:2026-08-14", "price_refresh", "n8n", "scheduled")
    repository.log_pipeline_event(first["id"], "info", "collect", "Başladı", {"count": 3})
    completed = repository.finish_pipeline_run(first["id"], "succeeded", {"checked": 3, "success": 3, "failure": 0})
    assert duplicate["duplicate"] is True
    assert duplicate["id"] == first["id"]
    assert completed["success_count"] == 3
    assert repository.list_pipeline_logs(run_id=first["id"])[0]["context"] == {"count": 3}


def test_forecasts_are_replaced_per_model_version(tmp_path: Path) -> None:
    repository = Repository(tmp_path / "forecast.db")
    repository.seed_books(Path(__file__).parents[1] / "data" / "books.json")
    rows = forecast_prices(history())
    assert repository.replace_price_forecasts("suc-ve-ceza", rows) == 15
    assert repository.replace_price_forecasts("suc-ve-ceza", rows) == 15
    assert len(repository.list_book_price_forecasts("suc-ve-ceza")) <= 15


class GeciciHata(RuntimeError):
    status_code = 502


@pytest.fixture
def hat(tmp_path: Path, monkeypatch):
    repository = Repository(tmp_path / "kesinti.db")
    monkeypatch.setattr(price_pipeline.time, "sleep", lambda _: None)
    monkeypatch.setattr(price_pipeline, "fetch_offer", lambda url: {"product_url": url})
    monkeypatch.setattr(repository, "list_offer_urls", lambda _: ["https://a.test", "https://b.test"])
    monkeypatch.setattr(repository, "list_verified_editions", lambda _: [])
    return repository


def _kesintili(gercek, hata_sayisi: int, durum: int = 502):
    cagrilar = []

    def cagir(*args, **kwargs):
        cagrilar.append(args)
        if len(cagrilar) <= hata_sayisi:
            hata = GeciciHata("Supabase isteği tamamlanamadı.")
            hata.status_code = durum
            raise hata
        return gercek(*args, **kwargs)

    cagir.cagrilar = cagrilar
    return cagir


def test_log_write_outage_does_not_stop_price_refresh(hat, monkeypatch) -> None:
    kaydedilen = []
    monkeypatch.setattr(hat, "save_retail_offer", _kesintili(kaydedilen.append, 1))
    monkeypatch.setattr(hat, "log_pipeline_event", _kesintili(None, 99))
    sonuc = price_pipeline.run_price_refresh(hat, retailer_ids=["kitapsec"])
    assert sonuc["status"] == "partial"
    assert sonuc["failure_count"] == 1
    assert kaydedilen == [{"product_url": "https://b.test"}]


def test_run_is_closed_after_a_transient_finish_failure(hat, monkeypatch) -> None:
    monkeypatch.setattr(hat, "save_retail_offer", lambda _: None)
    monkeypatch.setattr(hat, "finish_pipeline_run", _kesintili(hat.finish_pipeline_run, 2))
    assert price_pipeline.run_price_refresh(hat)["status"] == "succeeded"


def test_original_error_survives_when_closing_the_run_also_fails(hat, monkeypatch) -> None:
    def bozuk(_):
        raise ValueError("asıl hata")

    monkeypatch.setattr(hat, "list_offer_urls", bozuk)
    monkeypatch.setattr(hat, "log_pipeline_event", _kesintili(None, 99))
    monkeypatch.setattr(hat, "finish_pipeline_run", _kesintili(None, 99))
    with pytest.raises(ValueError, match="asıl hata"):
        price_pipeline.run_price_refresh(hat)


def test_forecast_retries_transient_reads_but_not_client_errors(hat, monkeypatch) -> None:
    monkeypatch.setattr(hat, "list_books", _kesintili(lambda: [], 2))
    assert price_pipeline.run_forecast_pipeline(hat)["status"] == "succeeded"

    kalici = _kesintili(None, 99, durum=403)
    monkeypatch.setattr(hat, "list_books", kalici)
    with pytest.raises(GeciciHata):
        price_pipeline.run_forecast_pipeline(hat, idempotency_key="kalici")
    assert len(kalici.cagrilar) == 1
