"""Bir sözün kaynağının kullanıcının kendi kayıtlarından bulunabildiğini kanıtlar.

"Bu söz hangi kitaptan?" sorusunda modele güvenmek yerine önce kullanıcının
kaydettiği alıntılara bakılır: orada kitap ve sayfa zaten yazılıdır. Yanlış
atfedilen sözler çok yaygın olduğu için bu eşleşme, uydurma riskini tamamen
ortadan kaldırır.
"""
import pytest

from app.services.ai import quote_lookup

KAYITLAR = [
    {"quote_text": "İnsan kendi kendini yaratır; bunu yaparken de en çok kendi inadına borçludur.",
     "book_title": "Martin Eden", "page_number": 164},
    {"quote_text": "Acı ve ıstırap, geniş bilinç ve derin yürek için her zaman kaçınılmazdır.",
     "book_title": "Suç ve Ceza", "page_number": 241},
]


@pytest.mark.parametrize("soru", [
    "Bu söz hangi kitaptan?",
    "“Acı ve ıstırap...” kime ait?",
    "bu alıntının kaynağı ne",
])
def test_kaynak_sorusu_taninir(soru: str) -> None:
    assert quote_lookup.kaynak_soruluyor(soru)


def test_kitap_sorusu_kaynak_sorusu_sayilmaz() -> None:
    assert not quote_lookup.kaynak_soruluyor("Bana kısa bir roman öner")
    assert not quote_lookup.kaynak_soruluyor("Martin Eden nasıl bir kitap?")


def test_birebir_alinti_kaynagiyla_bulunur() -> None:
    soru = '"Acı ve ıstırap, geniş bilinç ve derin yürek için her zaman kaçınılmazdır." bu hangi kitaptan?'
    eslesme = quote_lookup.alintiyi_bul(soru, KAYITLAR)
    assert eslesme is not None
    assert eslesme["quote"]["book_title"] == "Suç ve Ceza"
    assert eslesme["exact"] is True
    metin = quote_lookup.cevap_metni(eslesme)
    assert "Suç ve Ceza" in metin and "241" in metin
    assert "kendi kaydettiğin alıntılar" in metin


def test_kucuk_farklara_ragmen_bulunur() -> None:
    # Kullanıcı sözü ezbere, biraz değiştirerek yazmış olabilir.
    soru = "insan kendi kendini yaratir, bunu yaparken en cok kendi inadina borcludur bu kimin sozu"
    eslesme = quote_lookup.alintiyi_bul(soru, KAYITLAR)
    assert eslesme is not None
    assert eslesme["quote"]["book_title"] == "Martin Eden"


def test_eslesmeyen_soz_icin_tahmin_yurutulmez() -> None:
    soru = '"Bütün mutlu aileler birbirine benzer." bu hangi kitaptan?'
    assert quote_lookup.alintiyi_bul(soru, KAYITLAR) is None
    # Kayıt yoksa da sessizce çekilir; cevabı model verir.
    assert quote_lookup.alintiyi_bul(soru, []) is None


def test_cok_kisa_parca_eslestirilmez() -> None:
    # Kısa parçalar rastgele benzeşir; yanlış kaynak vermektense hiç vermemeli.
    assert quote_lookup.alintiyi_bul('"acı" hangi kitaptan?', KAYITLAR) is None
