"""Durable price collection orchestration; n8n only triggers this service."""

from __future__ import annotations

import logging
import random
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo

from app.services.pricing.price_forecasting import forecast_prices
from app.services.pricing.retailer_discovery import DISCOVERY, discover_offer, discover_offer_for_book
from app.services.pricing.retailer_offers import fetch_offer

# Seçim tüm fiyatsız kitaplar arasından yapılsın diye üst sınır geniş tutulur.
MAX_UNPRICED = 5000

logger = logging.getLogger(__name__)

_RETRY_DELAYS = (2, 5, 15)


def _retry(operation, *args):
    """Geçici sunucu hatalarında bekleyip yeniden dener.

    Yalnızca okumalar ve tekrarı zararsız yazmalar için kullanılmalıdır.
    """
    for delay in _RETRY_DELAYS:
        try:
            return operation(*args)
        except Exception as error:
            status = getattr(error, "status_code", None)
            if status is None or (status < 500 and status != 429):
                raise
            logger.warning("%s başarısız (HTTP %s), %s sn sonra yeniden denenecek.",
                           getattr(operation, "__name__", "işlem"), status, delay)
        time.sleep(delay)
    return operation(*args)


def _log(repository, run_id: str, level: str, stage: str, message: str, context: dict | None = None) -> None:
    """Günlük kaydı yardımcıdır; yazılamaması hattı durdurmamalıdır."""
    try:
        repository.log_pipeline_event(run_id, level, stage, message, context)
    except Exception as error:
        logger.warning("Hat günlüğü yazılamadı (HTTP %s): %s | %s/%s: %s %s",
                       getattr(error, "status_code", "?"), error, level, stage, message, context or "")


def _close_failed(repository, run_id: str, report: dict) -> None:
    """Çalışmayı başarısız kapatır; kapatılamazsa asıl hatayı gölgelemez."""
    try:
        _retry(repository.finish_pipeline_run, run_id, "failed", report)
    except Exception:
        logger.exception("Hat çalışması kapatılamadı: %s", run_id)


def _key(job_type: str, orchestrator: str, supplied: str | None = None) -> str:
    return supplied or f"{job_type}:{orchestrator}:{datetime.now(ZoneInfo('Europe/Istanbul')).date()}"


def run_forecast_pipeline(repository, *, idempotency_key: str | None = None,
                          orchestrator: str = "manual", trigger_kind: str = "manual",
                          limit: int = 500) -> dict:
    run = repository.create_pipeline_run(_key("price_forecast", orchestrator, idempotency_key),
                                         "price_forecast", orchestrator, trigger_kind)
    if run.get("duplicate"):
        return run
    report = {"checked": 0, "success": 0, "failure": 0, "skipped": 0, "forecast_points": 0}
    _log(repository, run["id"], "info", "forecast", "15 günlük tahmin üretimi başladı.")
    try:
        for book in _retry(repository.list_books)[:limit]:
            report["checked"] += 1
            history = _retry(repository.list_book_price_history, book["id"], 365)
            forecasts = forecast_prices(history)
            if not forecasts:
                report["skipped"] += 1
                continue
            report["forecast_points"] += _retry(repository.replace_price_forecasts, book["id"], forecasts)
            report["success"] += 1
        status = "succeeded" if not report["failure"] else "partial"
        _log(repository, run["id"], "info", "forecast", "Tahmin üretimi tamamlandı.", report)
        return _retry(repository.finish_pipeline_run, run["id"], status, report)
    except Exception as error:
        report["failure"] += 1
        _log(repository, run["id"], "error", "forecast", str(error)[:500])
        _close_failed(repository, run["id"], report)
        raise


def _refresh_retailer(repository, run_id: str, retailer_id: str, *, editions: list[dict], books: list[dict],
                      refresh_existing: bool, delay: float, max_candidates: int, deadline: float) -> dict:
    """Tek mağazanın turu: önce bilinen ürün sayfaları, sonra eksik baskılar ve kitaplar.

    İstekler mağaza içinde sırayla ve aralıklı gider; mağazaya aynı anda iki istek düşmez.
    """
    report = {"refreshed": 0, "discovered": 0, "not_found": 0, "errors": [], "time_limited": False}
    refreshed_isbns: set[str] = set()

    def in_time() -> bool:
        if time.monotonic() < deadline:
            return True
        report["time_limited"] = True
        return False

    def failed(stage: str, message: str, item: dict, error: Exception) -> None:
        item = {**item, "retailer": retailer_id, "error": str(error)[:300]}
        report["errors"].append(item)
        _log(repository, run_id, "warning", stage, message, item)

    def store(offer: dict | None) -> None:
        if offer:
            repository.save_retail_offer(offer)
            report["discovered"] += 1
        else:
            report["not_found"] += 1

    for url in _retry(repository.list_offer_urls, [retailer_id]) if refresh_existing else []:
        if not in_time():
            return report
        try:
            offer = fetch_offer(url)
            repository.save_retail_offer(offer)
            refreshed_isbns.add(offer.get("isbn"))
            report["refreshed"] += 1
        except Exception as error:  # noqa: BLE001 - tek teklif turu düşürmez
            failed("refresh", "Teklif yenilenemedi.", {"url": url}, error)
        time.sleep(random.uniform(max(2.0, delay), max(2.0, delay) + 1.5))
    for edition in editions:
        if edition["isbn"] in refreshed_isbns:
            continue
        if not in_time():
            return report
        try:
            store(discover_offer(edition, retailer_id, delay, max_candidates))
        except Exception as error:  # noqa: BLE001
            failed("discover", "Baskı fiyatı bulunamadı.", {"isbn": edition["isbn"]}, error)
    for book in books:
        if not in_time():
            return report
        try:
            store(discover_offer_for_book(book, retailer_id, delay, max_candidates))
        except Exception as error:  # noqa: BLE001
            failed("discover", "Eser fiyatı bulunamadı.", {"book_id": book["id"]}, error)
    return report


def _pick_books(repository, count: int) -> list[dict]:
    """Fiyatsız kitaplardan rastgele bir pay seçer.

    Hep listenin başı alınınca mağazalarda bulunmayan kitaplar her gün yeniden
    deneniyor, sıra diğerlerine hiç gelmiyordu.
    """
    if count <= 0:
        return []
    books = _retry(repository.list_unpriced_books, MAX_UNPRICED)
    return random.sample(books, min(count, len(books)))


def run_price_refresh(repository, *, idempotency_key: str | None = None,
                      orchestrator: str = "manual", trigger_kind: str = "manual",
                      limit: int = 20, retailer_ids: list[str] | None = None,
                      delay: float = 2.0, max_candidates: int = 5,
                      discover_books: int = 0, refresh_existing: bool = True,
                      max_minutes: float = 45) -> dict:
    """Mağazaları yan yana gezer; ``max_minutes`` dolunca yarım kalmadan biter."""
    retailer_ids = retailer_ids or ["kitapsec", "kitapsepeti", "bkmkitap"]
    invalid = set(retailer_ids) - set(DISCOVERY)
    if invalid:
        raise ValueError(f"Desteklenmeyen mağaza: {', '.join(sorted(invalid))}")
    run = repository.create_pipeline_run(_key("price_refresh", orchestrator, idempotency_key),
                                         "price_refresh", orchestrator, trigger_kind)
    if run.get("duplicate"):
        return run
    report = {"refreshed": 0, "discovered": 0, "not_found": 0, "errors": [], "time_limited": False}
    _log(repository, run["id"], "info", "collect", "Fiyat toplama başladı.", {
        "limit": limit, "retailers": retailer_ids, "discover_books": discover_books,
    })
    try:
        deadline = time.monotonic() + max_minutes * 60
        editions = _retry(repository.list_verified_editions, min(max(limit, 1), 500))
        books = _pick_books(repository, min(discover_books, 200))
        with ThreadPoolExecutor(max_workers=len(retailer_ids)) as pool:
            tours = [pool.submit(_refresh_retailer, repository, run["id"], retailer_id, editions=editions,
                                 books=books, refresh_existing=refresh_existing, delay=delay,
                                 max_candidates=max_candidates, deadline=deadline)
                     for retailer_id in retailer_ids]
            for tour in tours:
                result = tour.result()
                for key in ("refreshed", "discovered", "not_found"):
                    report[key] += result[key]
                report["errors"].extend(result["errors"])
                report["time_limited"] = report["time_limited"] or result["time_limited"]
        report["coverage"] = _retry(repository.catalog_coverage)
        status = "partial" if report["errors"] else "succeeded"
        _log(repository, run["id"], "info", "collect", "Fiyat toplama tamamlandı.", report)
        return _retry(repository.finish_pipeline_run, run["id"], status, report)
    except Exception as error:
        report["errors"].append({"stage": "pipeline", "error": str(error)[:500]})
        _log(repository, run["id"], "error", "pipeline", "Fiyat hattı durdu.", {"error": str(error)[:500]})
        _close_failed(repository, run["id"], report)
        raise


def _check_price_alerts(repository, run_id: str) -> dict:
    """Yeni fiyatlarla hedefine inen alarmları bildirir; hata tahmin adımını durdurmaz."""
    try:
        return {"status": "succeeded", "notifications_created": repository.evaluate_price_alerts()}
    except Exception as error:  # noqa: BLE001 - sonuç raporda "failed" olarak görünür
        _log(repository, run_id, "error", "alerts", "Fiyat alarmları denetlenemedi.",
                                      {"error": str(error)[:500]})
        return {"status": "failed", "error": str(error)[:500]}


def run_full_price_pipeline(repository, **kwargs) -> dict:
    refresh = run_price_refresh(repository, **kwargs)
    # Aynı gün tekrar çalıştırmada da denetlenir; bildirilen fiyat ikinci kez bildirilmez.
    alerts = _check_price_alerts(repository, refresh["id"])
    if refresh.get("duplicate"):
        return {"refresh": refresh, "alerts": alerts, "forecast": {"status": "skipped", "reason": "duplicate"}}
    forecast_key = f"price_forecast:{kwargs.get('orchestrator', 'manual')}:{datetime.now(ZoneInfo('Europe/Istanbul')).date()}"
    forecast = run_forecast_pipeline(repository, idempotency_key=forecast_key,
                                     orchestrator=kwargs.get("orchestrator", "manual"),
                                     trigger_kind=kwargs.get("trigger_kind", "manual"))
    return {"refresh": refresh, "alerts": alerts, "forecast": forecast}
