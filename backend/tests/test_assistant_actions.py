"""Asistanın konuştuğu kitabı rafa ekleyebildiğini kanıtlar.

Eylem çözümleyicisi yalnızca açık olan ekrandaki kitaplara bakıyordu. Asistan
bir kitap önerdiğinde kullanıcı "bunu okuyacaklarıma ekle" dediğinde hedef
bulunamıyor, hiçbir şey olmuyordu. Artık asistanın konuşma boyunca gösterdiği
kitaplar da aday; kitap adından, sırasından ya da bağlamdan seçiliyor.
"""
import pytest

from app.services.ai.assistant_actions import pending_action

EKRAN = {"books": [
    {"id": "b1", "title": "Sessiz Şehir", "author": "Yazar", "genre": "Roman", "position": 1},
    {"id": "b2", "title": "İkinci Kitap", "author": "Yazar", "genre": "Roman", "position": 2},
]}
ASISTANIN_ONERDIKLERI = [
    {"id": "o1", "title": "Martin Eden", "author": "Jack London", "genre": "Roman"},
    {"id": "o2", "title": "Suç ve Ceza", "author": "Dostoyevski", "genre": "Roman"},
]


def test_asistanin_onerdigi_kitap_rafa_eklenebilir() -> None:
    eylem = pending_action("Martin Eden'i okuyacaklarıma ekle", None, ASISTANIN_ONERDIKLERI)
    assert eylem is not None, "asistanın önerdiği kitap hedef olarak bulunamadı"
    assert eylem["action_type"] == "add_to_library"
    assert eylem["book_id"] == "o1"
    assert eylem["arguments"]["shelf"] == "to_read"


def test_baslik_gecmeden_baglamdan_secilir() -> None:
    eylem = pending_action("bunu kitaplığıma ekle", None, ASISTANIN_ONERDIKLERI[:1])
    assert eylem is not None and eylem["book_id"] == "o1"


def test_ekrandaki_kitap_oncelikli() -> None:
    eylem = pending_action("ikinci kitabı favorile", EKRAN, ASISTANIN_ONERDIKLERI)
    assert eylem["action_type"] == "favorite"
    assert eylem["book_id"] == "b2"


@pytest.mark.parametrize("istek, raf", [
    ("Suç ve Ceza'yı okuyacaklarıma ekle", "to_read"),
    ("Suç ve Ceza'yı bıraktım", "abandoned"),
    ("Suç ve Ceza'yı okuma listeme ekle", "to_read"),
])
def test_raf_istekten_cozulur(istek: str, raf: str) -> None:
    eylem = pending_action(istek, None, ASISTANIN_ONERDIKLERI)
    assert eylem["action_type"] == "add_to_library"
    assert eylem["arguments"]["shelf"] == raf, istek


def test_okudum_demek_bitirme_eylemi_uretir() -> None:
    eylem = pending_action("Martin Eden'i bitirdim", None, ASISTANIN_ONERDIKLERI)
    assert eylem["action_type"] == "finish_book"
    assert eylem["book_id"] == "o1"


def test_turkce_buyuk_harf_ve_eklere_takilmaz() -> None:
    eylem = pending_action("SUÇ VE CEZA'yı favorilerime ekle", None, ASISTANIN_ONERDIKLERI)
    assert eylem["action_type"] == "favorite"
    assert eylem["book_id"] == "o2"


def test_sayfa_ve_fiyat_eylemleri_korunur() -> None:
    ilerleme = pending_action("Martin Eden'de 180. sayfadayım", None, ASISTANIN_ONERDIKLERI)
    assert ilerleme["action_type"] == "update_progress"
    assert ilerleme["arguments"]["current_page"] == 180
    alarm = pending_action("Suç ve Ceza 250 tl'ye düşünce haber ver", None, ASISTANIN_ONERDIKLERI)
    assert alarm["arguments"]["target_price_minor"] == 25000


def test_hangi_kitap_oldugu_belirsizse_eylem_uretilmez() -> None:
    # İki aday var, hangisi olduğu söylenmemiş: tahmin yürütülmemeli.
    assert pending_action("bunu ekle", None, ASISTANIN_ONERDIKLERI) is None
    # Eylem olmayan cümle de eylem üretmemeli.
    assert pending_action("Martin Eden nasıl bir kitap?", None, ASISTANIN_ONERDIKLERI) is None
    # Aday yoksa hiçbir şey yapılmaz.
    assert pending_action("bunu rafa ekle", None, []) is None
