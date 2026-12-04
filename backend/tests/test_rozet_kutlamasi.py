"""Rozet kutlaması sunucuda izlenmeli.

Kutlanma bilgisi tarayıcıdaydı: kutlama bileşeni geç yüklenirse ilk okunan
küme boş çıkıyor, o anda kazanılmış rozet "zaten görülmüş" sayılıp sessizce
yutuluyordu. Yeni üye ilk rozetinin kutlamasını hiç görmeyebiliyordu.
"""
import os
from uuid import uuid4

os.environ.setdefault("DATABASE_PATH", "data/test_rozet_kutlamasi.db")

from app.runtime import repository  # noqa: E402


def _kullanici() -> str:
    return repository.create_user(f"Rozet {uuid4().hex[:6]}")["id"]


def _rozet(user_id: str, kod: str) -> dict:
    ozet = repository.gamification_summary(user_id)
    return next(rozet for rozet in ozet["badges"] if rozet["code"] == kod)


def test_a_freshly_earned_badge_is_not_celebrated_yet() -> None:
    user_id = _kullanici()
    repository.upsert_library_entry(user_id, book_id="suc-ve-ceza", shelf="reading", is_favorite=False)
    rozet = _rozet(user_id, "first_shelf")
    assert rozet["earned"] is True
    assert rozet["celebrated"] is False


def test_marking_a_badge_stops_it_from_being_celebrated_again() -> None:
    user_id = _kullanici()
    repository.upsert_library_entry(user_id, book_id="suc-ve-ceza", shelf="reading", is_favorite=False)
    # Rozet satırı ilk özet çağrısında yazılır; istemci de rozeti ancak
    # özetten gördükten sonra işaretler.
    assert _rozet(user_id, "first_shelf")["celebrated"] is False
    repository.mark_badges_celebrated(user_id, ["first_shelf"])
    assert _rozet(user_id, "first_shelf")["celebrated"] is True
    # İkinci çağrı ilk kutlama anını değiştirmemeli, hata da vermemeli.
    repository.mark_badges_celebrated(user_id, ["first_shelf"])
    assert _rozet(user_id, "first_shelf")["celebrated"] is True


def test_marking_does_not_touch_other_badges() -> None:
    user_id = _kullanici()
    repository.upsert_library_entry(user_id, book_id="suc-ve-ceza", shelf="reading", is_favorite=False)
    repository.mark_badges_celebrated(user_id, [])
    assert _rozet(user_id, "first_shelf")["celebrated"] is False
    repository.mark_badges_celebrated(user_id, ["reader_25"])
    assert _rozet(user_id, "first_shelf")["celebrated"] is False


def test_every_storage_implementation_marks_celebrations() -> None:
    """Dört yerde yaşayan bir yöntem: biri geride kalırsa o depoda kaybolur."""
    import inspect

    from app.database import Repository
    from app.repositories.contracts import RepositoryContract
    from app.repositories.sqlite import SQLiteRepository
    from app.supabase_repository import SupabaseRepository

    for uygulama in (Repository, SQLiteRepository, SupabaseRepository, RepositoryContract):
        assert hasattr(uygulama, "mark_badges_celebrated"), uygulama.__name__
        imza = inspect.signature(uygulama.mark_badges_celebrated).parameters
        assert "badge_codes" in imza, uygulama.__name__


def test_supabase_migration_backfills_existing_badges() -> None:
    """Sütun eklendiğinde eski rozetler kutlanmış sayılmalı, yoksa yığın kutlama olur."""
    from app.runtime import ROOT

    gocme = (ROOT / "database" / "supabase_badge_celebration.sql").read_text(encoding="utf-8")
    assert "add column if not exists celebrated_at" in gocme
    assert "set celebrated_at = earned_at" in gocme
