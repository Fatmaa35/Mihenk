"""Tohum katalogdaki kapakların veritabanına ve API'ye ulaştığını kanıtlar.

Kapak adresleri `data/books.json` içinde duruyor ve her açılışta katalogla
birlikte yazılıyor. Tohumlama sorgusu kapak sütununu taşımazsa kimse fark
etmez: kitaplar yine listelenir, yalnızca kapaksız görünürler. Bu testler o
sessiz kaybı yakalıyor.
"""
import json
import os
from pathlib import Path

os.environ.setdefault("DATABASE_PATH", "data/test_seed_covers.db")
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.runtime import ROOT, repository  # noqa: E402

client = TestClient(app)

TOHUM = json.loads((ROOT / "data" / "books.json").read_text(encoding="utf-8"))
KAPAKLI = {kitap["id"]: kitap["cover_url"] for kitap in TOHUM if kitap.get("cover_url")}


def test_tohumda_kapak_adresleri_var() -> None:
    assert KAPAKLI, "tohum katalogda hiç kapak adresi yok"


def test_kapak_dosyalari_diskte_duruyor() -> None:
    for book_id, adres in KAPAKLI.items():
        dosya = ROOT / "app" / adres.lstrip("/")
        assert dosya.is_file(), f"{book_id} için kapak dosyası yok: {adres}"


def test_kapaklar_veritabanina_yaziliyor() -> None:
    for book_id, adres in KAPAKLI.items():
        kitap = repository.book(book_id)
        assert kitap is not None, f"{book_id} katalogda yok"
        assert kitap["cover_url"] == adres, f"{book_id} kapağı veritabanına yazılmamış"


def test_kapak_dosyasi_sunuluyor() -> None:
    adres = next(iter(KAPAKLI.values()))
    response = client.get(adres)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/")
