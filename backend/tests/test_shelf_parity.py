"""API'nin kabul ettiği rafların Supabase yordamında da geçerli olduğunu kanıtlar.

Raf listesi üç yerde yaşıyor: API şeması, SQLite uygulaması ve Supabase'deki
`update_reading_progress` yordamı. Yordam 'abandoned' rafını reddediyordu;
kullanıcı bir kitabı bıraktığında üretimde "Veri hizmeti isteği
tamamlayamadı" hatası çıkıyor, yerelde hiçbir şey görünmüyordu. Bu test o
sessiz ayrışmayı yakalıyor.
"""
import re
from pathlib import Path

from app.schemas import Shelf
from app.runtime import ROOT

VERITABANI = ROOT / "database"
# Yordamı tanımlayan her dosya: hangisi en son çalışırsa o geçerli olduğu için
# üçü de doğru olmalı.
DOSYALAR = sorted(p for p in VERITABANI.glob("supabase*.sql")
                  if "create or replace function public.update_reading_progress" in p.read_text(encoding="utf-8"))

RAFLAR = set(Shelf.__args__)


def _yordam_raflari(metin: str) -> set[str]:
    govde = metin[metin.index("create or replace function public.update_reading_progress"):]
    kosul = re.search(r"p_shelf not in \(([^)]*)\)", govde)
    assert kosul, "yordamda raf denetimi bulunamadı"
    return set(re.findall(r"'([a-z_]+)'", kosul.group(1)))


def test_yordam_dosyalari_bulundu() -> None:
    assert DOSYALAR, "update_reading_progress tanımlayan dosya yok"


def test_her_raf_yordamda_gecerli() -> None:
    for dosya in DOSYALAR:
        kabul = _yordam_raflari(dosya.read_text(encoding="utf-8"))
        eksik = RAFLAR - kabul
        assert not eksik, f"{dosya.name}: yordam şu rafları reddediyor: {sorted(eksik)}"


def test_yordam_birakma_gerekcesini_aliyor() -> None:
    for dosya in DOSYALAR:
        metin = dosya.read_text(encoding="utf-8")
        govde = metin[metin.index("create or replace function public.update_reading_progress"):]
        imza = govde[: govde.index(")")]
        assert "p_abandonment_reason" in imza, f"{dosya.name}: yordam bırakma gerekçesini almıyor"
