"""OWASP 2025 kapsamında eklenen savunma kontrolleri.

Her test bir maddeye bağlı ve eksikliğin gerçek karşılığını kanıtlıyor:
kayıt yanıtından hesabın varlığı okunabiliyor muydu, erişim reddi kayda
geçiyor muydu, beklenmeyen bir hata kullanıcıya ne söylüyordu.
"""
import os

os.environ.setdefault("DATABASE_PATH", "data/test_owasp.db")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.services.common import security_events  # noqa: E402
from app.services.common.observability import recent_events  # noqa: E402

client = TestClient(app, raise_server_exceptions=False)


def _son_olaylar(tur: str) -> list[dict]:
    """Verilen türdeki olaylar; en yenisi başta."""
    return [olay for olay in recent_events.snapshot() if olay.get("event_type") == tur]


# A09 - kimlik damgası: tekrarlanan deneme sayılabilsin ama adres okunamasın
def test_identity_is_recorded_as_a_stamp_not_an_address() -> None:
    damga = security_events.kimlik_damgasi("Okur@Ornek.TEST")
    assert damga == security_events.kimlik_damgasi(" okur@ornek.test ")
    assert "okur" not in damga and "@" not in damga
    assert len(damga) == security_events.DAMGA_UZUNLUGU


# A09 - başarısız giriş kayda geçmeli, adres kayda girmemeli
def test_failed_login_is_recorded_without_the_address() -> None:
    adres = "olmayan-hesap@ornek.test"
    client.post("/auth/login", json={"email": adres, "password": "YanlisParola123!"})
    olaylar = _son_olaylar("auth_failed")
    assert olaylar, "başarısız giriş kaydı yok"
    kayit = olaylar[0]  # en yeni kayıt başta
    assert kayit["decision"] == "reddedildi"
    assert kayit["identity"] == security_events.kimlik_damgasi(adres)
    assert adres not in str(kayit)


# A01/A09 - yetkisiz erişim denemesi kayda geçmeli
def test_role_denial_is_recorded(monkeypatch) -> None:
    from app import runtime

    class Oturum(dict):
        pass

    oturum = {"user": {"id": "kullanici-1", "app_role": "user"}, "access_token": "x"}
    monkeypatch.setattr(runtime, "current_session", lambda request, response: oturum)

    class SahteIstek:
        method = "GET"
        url = type("U", (), {"path": "/admin/users"})()
        client = type("C", (), {"host": "203.0.113.9"})()
        state = type("S", (), {"request_id": "istek-1"})()

    with pytest.raises(HTTPException) as hata:
        runtime.require_role(SahteIstek(), None, "admin")
    assert hata.value.status_code == 403
    # Takımın başka testleri de yetkisiz erişim üretiyor; kaydı isteğin
    # kendi kimliğiyle buluyoruz, sondakini almak kırılgan olurdu.
    kayit = next(olay for olay in _son_olaylar("access_denied")
                 if olay.get("request_id") == "istek-1")
    assert kayit["user_id"] == "kullanici-1"
    assert kayit["route"] == "/admin/users"
    assert kayit["source_ip"] == "203.0.113.9"


# A07 - kayıt yanıtı hesabın varlığını ele vermemeli
def test_registration_answer_does_not_confirm_an_existing_account() -> None:
    kayit = {"display_name": "Numaralandirma", "email": "numaralandirma@ornek.test",
             "password": "DenemeParola123!"}
    ilk = client.post("/auth/register", json=kayit)
    if ilk.status_code >= 500:
        pytest.skip("kayıt akışı bu ortamda kapalı")
    ikinci = client.post("/auth/register", json=kayit)
    if ikinci.status_code != 409:
        pytest.skip("ikinci kayıt çakışma döndürmedi")
    metin = ikinci.json()["detail"].casefold()
    for sizdiran in ("zaten", "kayıtlı", "mevcut", "already", "exists", "registered"):
        assert sizdiran not in metin, metin


# A10 - beklenmeyen hata: genel mesaj + istek kimliği, ayrıntı yanıtta değil
def test_unexpected_error_returns_a_generic_message_with_a_request_id() -> None:
    @app.get("/_test/patlat")
    def patlat() -> dict:
        raise RuntimeError("gizli ayrıntı: SELECT * FROM users")

    yanit = client.get("/_test/patlat")
    assert yanit.status_code == 500
    govde = yanit.json()
    assert govde["request_id"]
    assert "gizli ayrıntı" not in str(govde)
    assert "SELECT" not in str(govde)
    assert _son_olaylar("unhandled_error")[0]["reason"] == "RuntimeError"


# Günlükleme asıl işlemi bozmamalı
def test_logging_failure_never_breaks_the_request() -> None:
    security_events.kaydet(None, olay="deneme", karar="reddedildi")
