"""Bir sözün hangi kitaptan geldiğini kullanıcının kendi kayıtlarından bulur.

Kullanıcı bir söz yapıştırıp "bu hangi kitaptan?" diye sorduğunda, cevabı
üretmeden önce bakılacak en güvenilir yer kendi kaydettiği alıntılardır: orada
kitap, sayfa ve tarih zaten kayıtlıdır. Model tahmin yürütmeden önce bu
eşleşme denenir, böylece kaynak uydurma riski olmadan kesin cevap verilir.

Eşleşme bulunamazsa burası sessizce çekilir; cevabı model verir.
"""

from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher

#: Sözün kaynağını soran kalıplar.
KAYNAK_SORULARI = (
    "hangi kitap", "hangi eser", "kimin sozu", "kime ait", "kim soylemis",
    "kim yazmis", "nerede geciyor", "hangi yazar", "kaynagi ne", "alintisi",
    "bu soz", "bu alinti", "sozu kimin",
)

#: Bir eşleşmenin sayılması için gereken en düşük benzerlik.
ESIK = 0.72
#: Çok kısa parçalar rastgele benzeşebilir.
EN_KISA_SOZ = 18


def sadelestir(metin: str) -> str:
    esler = str.maketrans("çğıöşüâîû", "cgiosuaiu")
    temiz = unicodedata.normalize("NFKC", metin).casefold().translate(esler)
    return re.sub(r"[^a-z0-9 ]+", " ", re.sub(r"\s+", " ", temiz)).strip()


def kaynak_soruluyor(message: str) -> bool:
    metin = sadelestir(message)
    return any(kalip in metin for kalip in KAYNAK_SORULARI)


def _sozu_ayikla(message: str) -> str:
    """Tırnak içindeki parçayı alır; yoksa cümlenin tamamını kullanır."""
    tirnaklar = re.findall(r"[\"“”'’«»](.{10,400}?)[\"“”'’«»]", message, flags=re.S)
    if tirnaklar:
        return max(tirnaklar, key=len)
    # Tırnak yoksa soru kalıbını atıp kalanı deneriz.
    return message


def alintiyi_bul(message: str, quotes: list[dict] | None) -> dict | None:
    """Mesajdaki sözü kullanıcının kayıtlı alıntılarıyla eşleştirir.

    Eşleşirse kitabı, sayfayı ve benzerliği döndürür; emin olunamıyorsa None.
    """
    if not quotes:
        return None
    aranan = sadelestir(_sozu_ayikla(message))
    if len(aranan) < EN_KISA_SOZ:
        return None

    en_iyi, en_iyi_oran = None, 0.0
    for alinti in quotes:
        kayitli = sadelestir(alinti.get("quote_text") or "")
        if len(kayitli) < EN_KISA_SOZ:
            continue
        # Birebir içerme en güçlü sinyal: kullanıcı kaydettiği sözü yapıştırmıştır.
        if kayitli in aranan or aranan in kayitli:
            oran = 1.0
        else:
            oran = SequenceMatcher(None, aranan, kayitli).ratio()
        if oran > en_iyi_oran:
            en_iyi, en_iyi_oran = alinti, oran

    if not en_iyi or en_iyi_oran < ESIK:
        return None
    return {
        "quote": en_iyi,
        "similarity": round(en_iyi_oran, 3),
        "exact": en_iyi_oran >= 0.995,
    }


def cevap_metni(eslesme: dict) -> str:
    """Bulunan kaynağı, nereden bilindiğini söyleyerek anlatır."""
    alinti = eslesme["quote"]
    baslik = alinti.get("book_title") or "kaydettiğin bir kitap"
    sayfa = alinti.get("page_number")
    yer = f" {sayfa}. sayfa" if sayfa else ""
    kesinlik = "Bu söz" if eslesme["exact"] else "Bu söze en çok benzeyen kayıt"
    return (
        f"{kesinlik} **{baslik}** kitabından{yer}.\n\n"
        f"> {alinti.get('quote_text', '').strip()}\n\n"
        "*Kaynak: kendi kaydettiğin alıntılar.*"
    )
