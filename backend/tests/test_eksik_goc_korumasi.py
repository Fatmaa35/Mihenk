"""Eksik bir veritabanı göçü uygulamayı sessizce kullanılamaz bırakmamalı.

Üç kez aynı şey oldu: kod canlıya çıktı, göç elle çalıştırılmayı bekledi ve
arada istekler anlamsız bir hatayla düştü. Sonuncusunda tek bir eksik sütun
bütün girişi engelledi, çünkü bootstrap her şeyi birlikte okuyor.
"""
import os

os.environ.setdefault("DATABASE_PATH", "data/test_goc_korumasi.db")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.runtime import repository  # noqa: E402
from app.services.common import schema_guard  # noqa: E402

client = TestClient(app)


def test_guard_finds_a_column_that_the_migration_never_added() -> None:
    eksik = repository.missing_columns({"user_badges": ["celebrated_at", "olmayan_sutun"]})
    assert eksik == {"user_badges": ["olmayan_sutun"]}


def test_guard_ignores_tables_that_do_not_exist() -> None:
    assert repository.missing_columns({"olmayan_tablo": ["x"]}) == {}


def test_every_expected_column_exists_in_the_local_schema() -> None:
    """Beklenti listesi şemayla uyuşmalı; uyuşmazsa koruma yanlış alarm verir."""
    eksik = schema_guard.eksik_sutunlari_bul(repository, sqlite=True)
    assert eksik == [], [item.column for item in eksik]


def test_readiness_stays_green_when_a_migration_is_missing(monkeypatch) -> None:
    """Sağlık kontrolü bu yola bakıyor: 503 dönmek uygulamayı hiç açmıyordu.

    Eksik göç uygulamayı kullanılamaz yapmaz - bootstrap eksik bölümü boş
    geçer - ama 503 dönen bir hazırlık yolu barındırma sağlayıcısına
    "bu sürümü yayına alma" der ve site tamamen kapanır.
    """
    from app.routers import platform

    beklenti = schema_guard.SutunBeklentisi("user_badges", "celebrated_at",
                                            "supabase_badge_celebration.sql")
    monkeypatch.setattr(platform, "eksik_sutunlar", [beklenti])
    yanit = client.get("/ready")
    assert yanit.status_code == 200
    assert yanit.json()["missing_migrations"] == ["supabase_badge_celebration.sql"]


def test_readiness_reports_nothing_when_every_migration_is_applied() -> None:
    assert "missing_migrations" not in client.get("/ready").json()


def test_bootstrap_survives_a_failing_badge_summary(monkeypatch) -> None:
    """Rozet özeti düşerse kullanıcı giriş sayfasına geri atılmamalı."""
    from app.routers import auth as auth_router

    def dusen(*args, **kwargs):
        raise RuntimeError("celebrated_at sütunu yok")

    monkeypatch.setattr(repository, "gamification_summary", dusen)
    sonuc = auth_router._isteğe_bagli("gamification", lambda: repository.gamification_summary("u"),
                                      auth_router.BOS_OYUNLASTIRMA)
    assert sonuc["badges"] == []
    assert sonuc["total_badges"] > 0
    assert set(sonuc) == {"xp", "level", "earned_count", "total_badges",
                          "showcase", "badges", "stats"}


def test_empty_gamification_matches_the_real_shape() -> None:
    """Boş şekil gerçek özetle aynı alanları taşımalı; eksikse arayüz patlar."""
    user_id = repository.create_user("Goc Korumasi")["id"]
    gercek = repository.gamification_summary(user_id)
    from app.routers.auth import BOS_OYUNLASTIRMA

    assert set(BOS_OYUNLASTIRMA) == set(gercek)
    assert set(BOS_OYUNLASTIRMA["level"]) == set(gercek["level"])


@pytest.mark.parametrize("yol", ["/health", "/ready"])
def test_platform_endpoints_still_answer(yol: str) -> None:
    assert client.get(yol).status_code == 200
