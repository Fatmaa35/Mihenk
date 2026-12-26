"""Günlük fiyat hattı, tarama bitince fiyat alarmlarını da denetler."""
import pytest

from app.services.pricing import price_pipeline


class FakeRepository:
    def __init__(self, alert_error: Exception | None = None):
        self.alert_error, self.events = alert_error, []

    def evaluate_price_alerts(self) -> int:
        if self.alert_error:
            raise self.alert_error
        self.events.append("alarm")
        return 2

    def log_pipeline_event(self, _run_id, level, stage, *_args) -> None:
        self.events.append((level, stage))


@pytest.fixture
def steps(monkeypatch):
    def install(repository, refresh):
        def run_refresh(*_args, **_kwargs):
            repository.events.append("tarama")
            return refresh

        def run_forecast(*_args, **_kwargs):
            repository.events.append("tahmin")
            return {"status": "succeeded"}

        monkeypatch.setattr(price_pipeline, "run_price_refresh", run_refresh)
        monkeypatch.setattr(price_pipeline, "run_forecast_pipeline", run_forecast)
    return install


def test_alerts_are_checked_after_prices_and_before_forecast(steps) -> None:
    repository = FakeRepository()
    steps(repository, {"id": "run"})
    result = price_pipeline.run_full_price_pipeline(repository)
    assert repository.events == ["tarama", "alarm", "tahmin"]
    assert result["alerts"] == {"status": "succeeded", "notifications_created": 2}


def test_a_failing_alert_check_is_reported_and_does_not_stop_the_forecast(steps) -> None:
    repository = FakeRepository(alert_error=RuntimeError("yetki yok"))
    steps(repository, {"id": "run"})
    result = price_pipeline.run_full_price_pipeline(repository)
    assert result["alerts"] == {"status": "failed", "error": "yetki yok"}
    assert repository.events == ["tarama", ("error", "alerts"), "tahmin"]


def test_a_repeated_run_still_checks_alerts(steps) -> None:
    """Aynı gün yeniden çalıştırma, ilkinde yarım kalan alarm denetimini tamamlar."""
    repository = FakeRepository()
    steps(repository, {"id": "run", "duplicate": True})
    result = price_pipeline.run_full_price_pipeline(repository)
    assert repository.events == ["tarama", "alarm"]
    assert result["alerts"]["notifications_created"] == 2
    assert result["forecast"]["status"] == "skipped"
