"""OWASP incelemesinde bulunan açıkların kapalı kaldığını kanıtlar."""
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.main import app
from app.supabase_repository import SupabaseRepository
from app.routers import auth as auth_routes
from app.services.common.security import ClientAddressMiddleware, LoginGuard, route_bucket

MOBILE = {"X-Mihenk-Client": "mobile"}


def _okur(client: TestClient) -> dict:
    yanit = client.post("/auth/register", headers=MOBILE, json={
        "display_name": "Okur", "email": f"owasp-{uuid4().hex[:8]}@example.com", "password": "en-az-sekiz"})
    assert yanit.status_code == 201
    return {**MOBILE, "Authorization": f"Bearer {yanit.headers['x-session-access-token']}"}


# A01 - bir kişinin aramasından çıkarılan bilgiler başkasına gösterilmemeli
def test_search_explanation_belongs_to_the_person_who_searched() -> None:
    client = TestClient(app)
    ilk, ikinci = _okur(client), _okur(client)
    arama = client.post("/me/recommendations", headers=ilk,
                        json={"character_description": "300 sayfadan kısa, savaş içermeyen polisiye roman", "limit": 3})
    assert arama.status_code == 200
    assert client.get("/me/recommendations/explanation", headers=ilk).json().get("applied_filters")
    assert client.get("/me/recommendations/explanation", headers=ikinci).json() == {}


# A07 - tek hesaba, adres değiştirerek yapılan parola denemeleri de sınırlanmalı
def test_password_guessing_is_limited_per_account(monkeypatch) -> None:
    monkeypatch.setattr(auth_routes, "login_guard", LoginGuard())
    monkeypatch.setattr(auth_routes, "rate_limits_on", lambda: True)
    client = TestClient(app)
    adres = f"hedef-{uuid4().hex[:8]}@example.com"
    govde = {"email": adres, "password": "yanlis-parola"}
    kodlar = [client.post("/auth/login", json=govde).status_code for _ in range(21)]
    assert kodlar == [401] * 20 + [429]
    assert client.post("/auth/login", json={**govde, "email": adres.upper()}).status_code == 429
    assert client.post("/auth/login", json={**govde, "email": "baska@example.com"}).status_code == 401


def _istek(path: str, method: str = "GET") -> Request:
    return Request({"type": "http", "method": method, "path": path, "headers": [], "query_string": b"",
                    "scheme": "https", "server": ("x", 443)})


# A07/A04 - sınırlar doğru uçlarda: açılıştaki oturum denetimi giriş hakkını yemesin,
# yapay zekâ çağıran her uç pahalı sayılsın
def test_rate_limit_buckets_match_the_cost_of_the_endpoint() -> None:
    assert route_bucket(_istek("/auth/me")) == "default"
    assert route_bucket(_istek("/auth/login", "POST")) == "auth"
    assert route_bucket(_istek("/recommendations/character", "POST")) == "llm"


# A07/A09 - sınır ve günlük, aradaki vekili değil kişiyi görmeli
@pytest.mark.parametrize("header,value,expected", [
    ("cf-connecting-ip", "198.51.100.7", "198.51.100.7"),
    ("cf-connecting-ip", "2001:db8::1", "2001:db8::1"),
    ("cf-connecting-ip", "uydurma", "testclient"),
    ("cf-connecting-ip", None, "testclient"),
    ("", "198.51.100.7", "testclient"),
])
def test_client_address_comes_only_from_the_configured_header(header, value, expected) -> None:
    async def adres(scope, receive, send):
        await JSONResponse({"host": scope["client"][0]})(scope, receive, send)

    client = TestClient(ClientAddressMiddleware(adres, header=header))
    basliklar = {"X-Forwarded-For": "203.0.113.5"}
    if value:
        basliklar["CF-Connecting-IP"] = value
    assert client.get("/", headers=basliklar).json()["host"] == expected


# A07 - erişim anahtarının süresi dolmuşken çıkış yapılınca oturum yine kapanmalı
def test_logout_with_an_expired_access_token_still_ends_the_session() -> None:
    cagrilar = []

    def sunucu(request: httpx.Request) -> httpx.Response:
        anahtar = request.headers.get("authorization", "")
        cagrilar.append((request.url.path, anahtar))
        if request.url.path == "/auth/v1/token":
            return httpx.Response(200, json={"access_token": "yeni", "refresh_token": "r2"})
        return httpx.Response(204 if anahtar == "Bearer yeni" else 401)

    depo = SupabaseRepository("https://ornek.supabase.co", "yayin")
    depo.client = httpx.Client(transport=httpx.MockTransport(sunucu))
    depo.close_session("eski", "r1")
    assert cagrilar[-1] == ("/auth/v1/logout", "Bearer yeni")


# A10 - bozuk girdi 500 değil, açık bir ret üretmeli
def test_malformed_input_is_rejected_without_a_server_error(monkeypatch) -> None:
    from app.routers import admin
    from dataclasses import replace

    client = TestClient(app, raise_server_exceptions=False)
    okur = _okur(client)
    assert client.get("/me/reading-plans/calendar?start=2026-99-99&end=2026-12-31", headers=okur).status_code == 422
    assert client.get("/books/isbn/" + "9" * 400).status_code == 400
    monkeypatch.setattr(admin, "settings", replace(admin.settings, pipeline_webhook_secret="s" * 32))
    yanit = client.post("/internal/pipelines/prices", headers={"X-Pipeline-Key": "ş".encode()},
                        json={"idempotency_key": "deneme-anahtari-0001"})
    assert yanit.status_code == 401


# A01 - bağlantıyla paylaşılan liste, sahibinin hesap kimliğini taşımamalı
def test_shared_list_does_not_expose_the_owner_id() -> None:
    client = TestClient(app)
    okur = _okur(client)
    liste = client.post("/me/reading-lists", headers=okur,
                        json={"title": "Paylaşılan", "description": "", "visibility": "unlisted"}).json()
    paylasilan = client.get(f"/shared/reading-lists/{liste['share_token']}")
    assert paylasilan.status_code == 200
    assert "owner_id" not in paylasilan.json()
