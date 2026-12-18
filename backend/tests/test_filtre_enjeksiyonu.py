"""PostgREST filtre enjeksiyonuna karşı kontrollerin gerçekten tuttuğunu kanıtlar.

PostgREST'te `or=(...)` ve `in.(...)` birer ifadedir: virgül ve parantez ayraç
görevi görür. Kullanıcıdan gelen bir değer bu ifadelerin içine ham girerse
filtreden çıkıp sorgunun anlamını değiştirebilir.

Buradaki testler yalnızca "iyi girdi çalışıyor" demiyor; her biri bir kaçış
denemesini reddedildiği için geçiyor. Yardımcıdaki doğrulama kaldırılırsa bu
testler kırmızıya döner.
"""

from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app.repositories.supabase.base import (
    FiltreHatasi,
    SupabaseBase,
    in_filtresi,
    or_filtresi,
)
from app.supabase_repository import SupabaseRepository


# Her biri PostgREST ifadesinden çıkmayı deneyen gerçek yükler.
KACIS_YUKLERI = [
    "x,user_id.neq.00000000",   # ifadeye yeni koşul ekler
    "x)",                        # grubu erken kapatır
    "x(y",                       # yeni grup açar
    "x,y",                       # listeye başka değer sokar
    "*",                         # joker
    "x.eq.y",                    # koşul gibi ayrıştırılır
]


@pytest.mark.parametrize("yuk", KACIS_YUKLERI)
def test_in_filtresi_kacisi_reddeder(yuk: str) -> None:
    with pytest.raises(FiltreHatasi):
        in_filtresi(["saglam-1", yuk])


@pytest.mark.parametrize("yuk", KACIS_YUKLERI)
def test_or_filtresi_esitlikte_kacisi_reddeder(yuk: str) -> None:
    with pytest.raises(FiltreHatasi):
        or_filtresi((("book_id", "eq", yuk),))


def test_in_filtresi_saglam_kimlikleri_gecirir() -> None:
    # Olumsuz testin tek başına anlamı yok: izin verilmesi gerekeni de
    # geçirdiğini göstermezse kontrol herkesi kilitliyor olabilir.
    assert in_filtresi(["abc-123", "DEF_456"]) == "in.(abc-123,DEF_456)"
    assert in_filtresi(["a1"], disinda=True) == "not.in.(a1)"


def test_or_filtresi_bekleneni_kurar() -> None:
    assert or_filtresi(
        (("book_id", "eq", "k1"), ("custom_book_id", "eq", "k1"))
    ) == "(book_id.eq.k1,custom_book_id.eq.k1)"


def test_or_filtresi_arama_kalibina_izin_verir_ayraci_reddeder() -> None:
    # ilike kalıpları yıldız ve boşluk taşır; ayraç taşıyamaz.
    assert or_filtresi((("title", "ilike", "*kayıp zaman*"),)) == "(title.ilike.*kayıp zaman*)"
    with pytest.raises(FiltreHatasi):
        or_filtresi((("title", "ilike", "*a*,author.ilike.*b*"),))


def test_or_filtresi_sutun_ve_islec_dogrular() -> None:
    with pytest.raises(FiltreHatasi):
        or_filtresi((("book_id);drop", "eq", "k1"),))
    with pytest.raises(FiltreHatasi):
        or_filtresi((("book_id", "eq.x", "k1"),))


def test_istek_katmani_ic_ice_parantezi_durdurur() -> None:
    # İkinci savunma katmanı: yardımcıyı atlayan kodu da yakalamalı.
    with pytest.raises(FiltreHatasi):
        SupabaseBase._filtreleri_dogrula({"or": "(book_id.eq.x,(y))"})
    with pytest.raises(FiltreHatasi):
        SupabaseBase._filtreleri_dogrula({"id": "in.(a,(b))"})
    # Sağlam ifadeler geçmeli.
    SupabaseBase._filtreleri_dogrula({"or": "(book_id.eq.x,custom_book_id.eq.x)"})
    SupabaseBase._filtreleri_dogrula({"id": "in.(a,b)", "limit": 10})


def test_okuma_seanslari_kotu_kitap_kimligini_supabaseye_gondermez() -> None:
    """Çağrı noktası gerçekten korunuyor mu.

    Yardımcının doğru olması yetmez; çağıran kod onu kullanmıyorsa açık
    duruyordur. Bu test kötü kimlikle istek çıkmadığını kanıtlıyor.
    """
    cikan_istekler = []

    def handler(request: httpx.Request) -> httpx.Response:
        cikan_istekler.append(request)
        return httpx.Response(200, json=[])

    repository = SupabaseRepository("https://project.supabase.co", "test-publishable-key")
    repository.client.close()
    repository.client = httpx.Client(transport=httpx.MockTransport(handler))

    with pytest.raises(FiltreHatasi):
        repository.list_reading_sessions(
            "kullanici-1", book_id="x,user_id.neq.baskasi", limit=10, access_token="jeton"
        )
    assert cikan_istekler == []


def test_okuma_seanslari_saglam_kimlikte_beklenen_filtreyi_kurar() -> None:
    cikan_istekler = []

    def handler(request: httpx.Request) -> httpx.Response:
        cikan_istekler.append(request)
        return httpx.Response(200, json=[])

    repository = SupabaseRepository("https://project.supabase.co", "test-publishable-key")
    repository.client.close()
    repository.client = httpx.Client(transport=httpx.MockTransport(handler))

    repository.list_reading_sessions("kullanici-1", book_id="kitap-1", limit=10, access_token="jeton")

    sorgu = parse_qs(urlparse(str(cikan_istekler[0].url)).query)
    assert sorgu["or"] == ["(book_id.eq.kitap-1,custom_book_id.eq.kitap-1)"]
    # Kullanıcı kısıtı ayrı bir parametre olarak kalmalı: or ifadesi onu
    # gevşetirse başkasının seansları görünür.
    assert sorgu["user_id"] == ["eq.kullanici-1"]


def test_ham_filtre_kurulumu_geri_gelmesin() -> None:
    """Düzeltmenin aşınmasını engelleyen nöbetçi.

    Yeni bir `f"in.({...})"` ya da elle kurulmuş bir `or=` ifadesi eklendiğinde
    bu test kırmızıya döner ve yazan kişiyi doğrulayan yardımcıya yönlendirir.
    """
    import pathlib
    import re

    kok = pathlib.Path(__file__).resolve().parents[1] / "app" / "repositories" / "supabase"
    kalip = re.compile(r'f"(not\.)?in\.\(|params\["(or|and)"\]\s*=\s*f?"')
    suclular = [
        f"{yol.name}:{no}"
        for yol in sorted(kok.glob("*.py"))
        for no, satir in enumerate(yol.read_text(encoding="utf-8").splitlines(), 1)
        if kalip.search(satir)
    ]
    assert not suclular, (
        "Filtre ifadesi elle kuruluyor; in_filtresi/or_filtresi kullanın: " + ", ".join(suclular)
    )
