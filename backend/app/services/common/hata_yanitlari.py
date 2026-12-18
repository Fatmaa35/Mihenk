"""Uygulama genelinde paylaşılan hata yanıtları."""
from __future__ import annotations

from fastapi import Request
from fastapi.responses import JSONResponse

from app.repositories.supabase.base import SupabaseRequestError
from app.services.common import security_events
from app.services.common.observability import metrics


def filtre_hatasi_yaniti(request: Request, error: Exception) -> JSONResponse:
    """Geçersiz bir filtre değeri: istek veri katmanına hiç ulaşmadı.

    Ayrıntı dönmüyoruz; hangi karakterin elendiğini söylemek saldırgana
    doğrulamanın şeklini öğretir. Olay güvenlik günlüğüne düşüyor.
    """
    security_events.kaydet(
        request, olay="filter_rejected", karar="reddedildi",
        sebep="filtre değeri doğrulamadan geçmedi", sayac="filter_rejected",
    )
    return JSONResponse(status_code=400, content={"detail": "Geçersiz istek parametresi."})


def supabase_hatasi_yaniti(request: Request, error: SupabaseRequestError) -> JSONResponse:
    status = error.status_code if error.status_code in {401, 403, 409, 429} else 502
    # Alarm sayacına yalnızca sunucu arızaları girer: 401/409/429 normal
    # kullanımın parçası ve sayılınca alarmı sıradan trafikle dolduruyordu.
    metrics.increment("supabase_errors" if status >= 500 else "supabase_client_errors")
    message = {
        401: "Oturum doğrulanamadı.", 403: "Bu işlem için yetkiniz yok.",
        409: "İşlem mevcut kayıtla çakışıyor.", 429: "İstek sınırına ulaşıldı. Lütfen daha sonra deneyin.",
    }.get(status, "Veri hizmeti isteği tamamlayamadı. Lütfen daha sonra deneyin.")
    return JSONResponse(status_code=status, content={"detail": message})
