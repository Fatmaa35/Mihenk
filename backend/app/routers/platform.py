"""Feature-scoped HTTP routes extracted from the application composition root."""
from html import escape
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import HTMLResponse, RedirectResponse
from app.runtime import *  # noqa: F403 - explicit shared runtime boundary
from app.services.common import schema_guard
from app.services.common.spa_pages import SPA_ROUTES

router = APIRouter()

SPA_PAGE = STATIC_DIR / "generated" / "index.html"
# Eski arayüzün `?view=` bağlantıları (yer imleri, e-postalar) yeni adreslere yönlenir.
CLASSIC_VIEW_ROUTES = {
    "discover": "/bugun", "catalog": "/kesfet", "library": "/kitapligim", "community": "/topluluk",
    "growth": "/topluluk?sekme=kulupler", "reading-mode": "/odak", "insights": "/profil",
    "alerts": "/bildirimler?sekme=alarmlar", "settings": "/ayarlar", "quality": "/yonetim",
}
FRONTEND_MISSING = (
    "<!doctype html><html lang=\"tr\"><meta charset=\"utf-8\"><title>Mihenk</title>"
    "<p>Arayüz henüz derlenmedi. <code>frontend</code> klasöründe <code>npm ci</code> ve "
    "<code>npm run build</code> komutlarını çalıştırın.</p></html>"
)


def spa_page() -> Response:
    if not SPA_PAGE.exists():
        return HTMLResponse(FRONTEND_MISSING, status_code=503)
    return FileResponse(SPA_PAGE, media_type="text/html; charset=utf-8", headers={"Cache-Control": "no-cache"})


@router.get("/", include_in_schema=False)
def home() -> Response:
    return spa_page()


for _route in SPA_ROUTES:
    router.add_api_route(f"/{_route}", spa_page, methods=["GET"], include_in_schema=False)


@router.get("/classic", include_in_schema=False)
def classic_redirect(view: str | None = None) -> RedirectResponse:
    """Klasik arayüz kaldırıldı; eski bağlantılar yeni karşılıklarına gider."""
    return RedirectResponse(CLASSIC_VIEW_ROUTES.get(view or "", "/"), status_code=308)


@router.get("/service-worker.js", include_in_schema=False)
def service_worker() -> FileResponse:
    """Servis çalışanı kökten sunulur; böylece tüm uygulama sayfalarını kontrol edebilir (PWA)."""
    return FileResponse(STATIC_DIR / "service-worker.js", media_type="text/javascript; charset=utf-8",
                        headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"})


def legal_page(path: Path) -> HTMLResponse:
    """İşletmeci adını ve iletişim adresini ortam ayarlarından sayfaya yazar."""
    page = path.read_text(encoding="utf-8")
    for key, value in (("LEGAL_ENTITY_NAME", settings.legal_entity_name),
                       ("PRIVACY_CONTACT_EMAIL", settings.privacy_contact_email)):
        page = page.replace("{{" + key + "}}", escape(value))
    return HTMLResponse(page)


@router.get("/privacy", include_in_schema=False)
def privacy_notice() -> HTMLResponse:
    return legal_page(PRIVACY_PAGE)


@router.get("/hesap-silme", include_in_schema=False)
def account_deletion_notice() -> HTMLResponse:
    """Play Store'un istediği, uygulama dışından açılabilen hesap silme sayfası."""
    return legal_page(ACCOUNT_DELETION_PAGE)


@router.get("/health")
def health() -> dict:
    if settings.app_environment == "production":
        return {"status": "ok"}
    return {
        "status": "ok",
        "data_backend": settings.data_backend,
        "books": len(repository.list_books()),
        "llm_enabled": explainer.enabled,
        "ai_provider": settings.ai_provider,
        "ai_model": getattr(explainer, "model", None),
        "llm_profiles": {
            MATCHER_PROFILE.name: {
                "temperature": MATCHER_PROFILE.temperature,
                "output": "structured_json",
            },
            ASSISTANT_PROFILE.name: {
                "temperature": ASSISTANT_PROFILE.temperature,
                "output": "markdown_text",
                "history_messages": ASSISTANT_PROFILE.max_history_messages,
            },
        },
        "scoring": {"character": 0.45, "themes": 0.15, "reading_history": 0.40},
        "semantic_search": type(services.search_index).__name__,
    }


@router.get("/ready")
def ready() -> dict:
    books = repository.list_books()
    if not books:
        raise HTTPException(status_code=503, detail="Katalog hazır değil.")
    # Eksik göç burada 503 vermez. Barındırma sağlayıcısı bu yolu sağlık
    # kontrolü olarak kullanıyor: 503 dönmek uygulamayı hiç ayağa kaldırmıyor,
    # yani bir sütunu eksik olan kurulum tamamen kapanıyordu. Sebebi görünür
    # kılmak yetiyor, kapatmak değil; bootstrap zaten eksik bölümü boş geçiyor.
    rapor: dict = {"status": "ready"}
    if eksik_sutunlar:
        rapor["missing_migrations"] = sorted({item.migration for item in eksik_sutunlar})
    if settings.app_environment == "production":
        return rapor
    return {**rapor, "catalog_books": len(books), "backend": settings.data_backend}
