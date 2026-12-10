"""Mihenk FastAPI composition root."""
import logging

from fastapi import Request
from fastapi.responses import JSONResponse

from app.runtime import app, current_session, httpx, require_role, repository, services, settings
from app.supabase_repository import SupabaseRequestError
from app.services.common import security_events
from app.services.common.observability import metrics
from fastapi.exceptions import RequestValidationError
from app.routers.platform import router as platform_router
from app.routers.auth import router as auth_router
from app.routers.library import router as library_router
from app.routers.recommendations import router as recommendations_router
from app.routers.admin import router as admin_router
from app.routers.community import router as community_router
from app.routers.catalog import router as catalog_router
from app.routers.pricing import router as pricing_router
from app.routers.live_rooms import router as live_rooms_router
from app.routers.product import create_product_router
from app.routers.beta import create_beta_router

@app.exception_handler(SupabaseRequestError)
def supabase_error_handler(request: Request, error: SupabaseRequestError) -> JSONResponse:
    metrics.increment("supabase_errors")
    status = error.status_code if error.status_code in {401, 403, 409, 429} else 502
    message = {
        401: "Oturum doğrulanamadı.", 403: "Bu işlem için yetkiniz yok.",
        409: "İşlem mevcut kayıtla çakışıyor.", 429: "İstek sınırına ulaşıldı. Lütfen daha sonra deneyin.",
    }.get(status, "Veri hizmeti isteği tamamlayamadı. Lütfen daha sonra deneyin.")
    return JSONResponse(status_code=status, content={"detail": message})


@app.exception_handler(Exception)
def unhandled_error_handler(request: Request, error: Exception) -> JSONResponse:
    """Beklenmeyen hatada kullanıcıya genel mesaj, günlüğe tam ayrıntı.

    Bunun öncesinde yakalanmamış bir hata Starlette'in varsayılan yanıtına
    düşüyordu: kullanıcı neyin yanlış gittiğini anlatamıyor, biz de hangi
    isteğin düştüğünü bulamıyorduk. İkisini birbirine bağlayan şey istek
    kimliği; kullanıcı onu söyleyince kayıt doğrudan bulunabiliyor.

    Hatanın kendisi yanıta girmez: hata metinleri sorgu, dosya yolu ve
    yapılandırma adı sızdırabilir.
    """
    request_id = getattr(request.state, "request_id", None)
    metrics.increment("unhandled_errors")
    logging.getLogger("mihenk.errors").exception(
        "unhandled_error request_id=%s method=%s path=%s",
        request_id, request.method, request.url.path,
    )
    security_events.kaydet(request, olay="unhandled_error", karar="hata",
                           sebep=type(error).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "Beklenmeyen bir hata oluştu. Yeniden deneyin; sürerse "
                           "destek isterken aşağıdaki numarayı paylaşın.",
                 "request_id": request_id},
    )


@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, error: RequestValidationError) -> JSONResponse:
    # Pydantic's default response includes submitted input (including passwords).
    return JSONResponse(status_code=422, content={"detail": [
        {"loc": item["loc"], "msg": item["msg"], "type": item["type"]}
        for item in error.errors()
    ]})



for feature_router in (
    platform_router,
    auth_router,
    library_router,
    recommendations_router,
    admin_router,
    community_router,
    catalog_router,
    pricing_router,
    live_rooms_router,
):
    app.include_router(feature_router)

app.include_router(create_product_router(
    repository=repository,
    services=services,
    settings=settings,
    current_session=current_session,
    require_role=require_role,
))
app.include_router(create_beta_router(
    repository=repository,
    current_session=current_session,
    require_role=require_role,
))

__all__ = ["app", "repository"]
