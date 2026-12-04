"""Kaynaklar sohbet geçmişinde kalıcı olmalı.

Kaynaklar yalnızca canlı yanıtta görünüyordu; sayfa yenilendiğinde
kayboluyorlardı. Bu testler sütunun yazıldığını, geri okunduğunu ve eski
mesajların boş liste ile açıldığını kanıtlıyor.
"""
import os
from uuid import uuid4

os.environ.setdefault("DATABASE_PATH", "data/test_chat_sources.db")

from app.runtime import repository  # noqa: E402

KAYNAKLAR = [
    {"title": "Resmî ödül sitesi", "url": "https://ornek.org/odul", "domain": "ornek.org"},
]


def _kullanici() -> str:
    return repository.create_user(f"Kaynak Testi {uuid4().hex[:6]}")["id"]


def test_sources_survive_a_round_trip() -> None:
    user_id = _kullanici()
    oturum = repository.create_chat_session(user_id)
    repository.save_chat_message(user_id, oturum["id"], "assistant", "Ödül 2026'da verildi.",
                                 sources=KAYNAKLAR)
    mesajlar = repository.chat_messages(user_id, oturum["id"])
    assert mesajlar[-1]["sources"] == KAYNAKLAR


def test_messages_saved_without_sources_read_back_as_empty_list() -> None:
    user_id = _kullanici()
    oturum = repository.create_chat_session(user_id)
    repository.save_chat_message(user_id, oturum["id"], "user", "Novella nedir?")
    assert repository.chat_messages(user_id, oturum["id"])[-1]["sources"] == []


def test_every_storage_implementation_accepts_sources() -> None:
    """Dört yerde yaşayan bir alan: üç uygulama ve sözleşme aynı imzayı taşımalı.

    Biri geride kalırsa kaynaklar yalnızca o depoda sessizce kaybolur.
    """
    import inspect

    from app.database import Repository
    from app.repositories.contracts import RepositoryContract
    from app.repositories.sqlite import SQLiteRepository
    from app.supabase_repository import SupabaseRepository

    for uygulama in (Repository, SQLiteRepository, SupabaseRepository, RepositoryContract):
        imza = inspect.signature(uygulama.save_chat_message).parameters
        assert "sources" in imza, uygulama.__name__


def test_supabase_schema_and_migration_carry_the_column() -> None:
    """Supabase tarafında sütun yoksa PostgREST ekleme isteğini reddeder."""
    from app.runtime import ROOT

    veritabani = ROOT / "database"
    gocme = (veritabani / "supabase_chat_sources.sql").read_text(encoding="utf-8")
    assert "add column if not exists sources" in gocme
    sema = (veritabani / "supabase_schema.sql").read_text(encoding="utf-8")
    mesajlar = sema[sema.index("create table public.chat_messages"):]
    assert "sources jsonb not null default '[]'::jsonb" in mesajlar[:mesajlar.index(");")]
