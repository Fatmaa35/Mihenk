"""Sohbetteki isteği bir kitaplık eylemine çevirir.

Asistan bir kitaptan söz ettiğinde kullanıcı "bunu okuyacaklarıma ekle"
diyebilmeli. Eylem adayları üç yerden gelir: açık olan ekrandaki kitaplar,
asistanın konuşma boyunca gösterdiği kitaplar ve kişinin kendi rafları.
Raflardaki kitap yalnızca adı yazılınca seçilir; "bunu" gibi sözlerde
kitaplıktan tahmin yürütülmez.

Eylem burada yalnızca *önerilir*; kullanıcı onaylayana kadar hiçbir şey
yazılmaz. Onay akışı arayüzde.
"""

from __future__ import annotations

import re
import unicodedata

#: Kullanıcının söyleyebileceği raf adları.
SHELF_SIGNALS = (
    ("abandoned", ("biraktim", "birakiyorum", "yarida biraktim", "biraktiklarima")),
    ("read", ("okuduklarima", "okudum olarak", "bitirdiklerime")),
    ("reading", ("okuyorum olarak", "basladim", "okuduklarim arasina degil")),
    ("to_read", ("okuyacaklarima", "okuma listeme", "rafa ekle", "kitapligima ekle",
                 "listeme ekle", "kaydet")),
)

ORDINALS = {
    "ilk": 1, "birinci": 1, "ikinci": 2, "ucuncu": 3, "dorduncu": 4, "besinci": 5,
    "sonuncu": -1, "sondaki": -1,
}

SHELF_LABELS = {
    "to_read": "okuyacaklarına eklensin",
    "reading": "okuduklarına alınsın",
    "read": "okundu olarak işaretlensin",
    "abandoned": "bıraktıkların arasına alınsın",
}


def sadelestir(metin: str) -> str:
    """Türkçe harfleri karşılaştırmaya elverişli hale getirir."""
    esler = str.maketrans("çğıöşüâîû", "cgiosuaiu")
    # "İ" küçülünce ardında ayrı bir nokta işareti bırakır; "istanbul" yazan da eşleşsin.
    temiz = unicodedata.normalize("NFKC", metin).casefold().replace("\u0307", "").translate(esler)
    return re.sub(r"\s+", " ", temiz)


def _adaylar(active_view_context: dict | None, recent_books: list[dict] | None) -> list[dict]:
    """Ekrandaki kitaplar önce, asistanın gösterdikleri sonra; kimliğe göre tekilleşir."""
    görülen: set[str] = set()
    adaylar: list[dict] = []
    for kaynak in ((active_view_context or {}).get("books") or [], recent_books or []):
        for kitap in kaynak:
            kimlik = kitap.get("id")
            if not kimlik or kimlik in görülen:
                continue
            görülen.add(kimlik)
            adaylar.append(kitap)
    return adaylar


def _kitabi_sec(metin: str, adaylar: list[dict]) -> dict | None:
    """Sözü edilen kitabı başlığından ya da sırasından bulur.

    Hiçbiri yoksa ve ortada tek aday varsa o seçilir. Birden çok kitap
    konuşulurken "bunu ekle" gibi belirsiz bir istek karşılıksız bırakılır:
    yanlış kitabı rafa eklemektense asistanın hangisi olduğunu sorması doğru.
    """
    # Başlık eşleşmesi en güvenilir yol: kullanıcı adını söylemişse o kitaptır.
    başlığa_göre = [
        kitap for kitap in adaylar
        if (başlık := sadelestir(kitap.get("title") or "")) and len(başlık) > 3 and başlık in metin
    ]
    if len(başlığa_göre) == 1:
        return başlığa_göre[0]
    if len(başlığa_göre) > 1:
        # Birden çok başlık geçiyorsa en uzun eşleşme kazanır ("Suç ve Ceza"
        # ile "Suç" aynı cümlede geçebilir).
        return max(başlığa_göre, key=lambda kitap: len(sadelestir(kitap.get("title") or "")))

    for etiket, sıra in ORDINALS.items():
        if etiket in metin:
            if sıra == -1:
                return adaylar[-1] if adaylar else None
            return adaylar[sıra - 1] if sıra <= len(adaylar) else None

    # "Bunu ekle" ancak ortada tek aday varsa tekildir. Birden çok kitap
    # konuşulurken yanlış kitabı rafa eklemektense hiçbir şey yapmamak doğru:
    # eylem üretilmeyince asistan hangisi olduğunu sorar.
    if len(adaylar) == 1:
        return adaylar[0]
    return None


def _eylemi_sec(metin: str) -> tuple[str, dict, str] | None:
    """Hangi eylemin istendiğini ve argümanlarını çıkarır."""
    fiyat = re.search(r"(\d{1,6})(?:[.,](\d{1,2}))?\s*(?:tl|₺)", metin)
    sayfa = re.search(r"(\d{1,6})[.]?\s*sayfa", metin)

    if fiyat and any(iz in metin for iz in ("dus", "haber ver", "alarm", "indirim")):
        kurus = int(fiyat.group(1)) * 100 + int((fiyat.group(2) or "0").ljust(2, "0"))
        return "set_price_alert", {"target_price_minor": kurus}, "fiyat alarmı kurulsun"

    # "40. sayfada bıraktım" kalınan yeri söyler; "yarıda bıraktım" ise rafı.
    ilerleme = any(iz in metin for iz in ("sayfadayim", "sayfaya geldim", "ilerleme", "kaldim", "kaydet", "guncelle"))
    if sayfa and (ilerleme or ("biraktim" in metin and "yarida" not in metin)):
        return "update_progress", {"current_page": int(sayfa.group(1))}, "okuma ilerlemesi güncellensin"

    if any(iz in metin for iz in ("favorile", "favoriye ekle", "favorilerime ekle", "favorim")):
        return "favorite", {}, "favorilere eklensin"

    # Raf isteği: önce en belirgin ifadeler, sonra genel "ekle".
    for raf, izler in SHELF_SIGNALS:
        if any(iz in metin for iz in izler):
            if raf == "read":
                return "finish_book", {}, SHELF_LABELS["read"]
            return "add_to_library", {"shelf": raf}, SHELF_LABELS[raf]

    if any(iz in metin for iz in ("bitirdim", "tamamladim", "okudum olarak")):
        return "finish_book", {}, SHELF_LABELS["read"]

    # Son çare: raf adı geçmeyen sade bir "ekle" isteği okuma listesine gider.
    if "ekle" in metin:
        return "add_to_library", {"shelf": "to_read"}, SHELF_LABELS["to_read"]
    return None


#: Kitaplıktaki bir kitabın adı geçse de işlem istenmediğini gösteren sözler.
BASKA_ISTEK = re.compile(
    r"\?|\b(?:mi|mu)(?:yim|yum|sin|sun|yiz|yuz|siniz|sunuz)?\b"
    r"|\b(?:ne|neden|niye|nasil|kac\w*|hangi\w*|kim\w*|nerede)\b"
    r"|\b(?:oner|tavsiye|benzer|anlat|acikla|ozet|yorum|karsilastir|alinti|cikar|kaldir|sil|degil)"
)
#: Kitap zaten raftayken sade "ekle" ya da "kaydet" raf değiştirme isteği sayılmaz.
OKUMA_LISTESI = ("okuyacaklarima", "okuma listeme")
KISA_AD = 8


def _adi_geciyor(metin: str, başlık: str) -> bool:
    """Ad sözcük başında aranır; kısa adın ardından yalnızca kesme işareti ya da boşluk gelebilir."""
    son = r"(?!\w)" if len(başlık) < KISA_AD else ""
    return len(başlık) > 2 and re.search(rf"(?<!\w){re.escape(başlık)}{son}", metin) is not None


def _raftan_sec(metin: str, kitaplık: list[dict]) -> dict | None:
    """Adı yazılan tek kitabı bulur; iki ayrı kitap geçiyorsa seçim yapmaz."""
    if BASKA_ISTEK.search(metin):
        return None
    bulunan = {sadelestir(kitap["title"]): kitap for kitap in kitaplık
               if kitap.get("id") and _adi_geciyor(metin, sadelestir(kitap.get("title") or ""))}
    # "Suç ve Ceza" yazılınca "Suç" da eşleşir; daha uzun adın parçası olan elenir.
    adlar = [ad for ad in bulunan if not any(ad != diğer and ad in diğer for diğer in bulunan)]
    return bulunan[adlar[0]] if len(adlar) == 1 else None


def pending_action(
    message: str,
    active_view_context: dict | None = None,
    recent_books: list[dict] | None = None,
    library_books: list[dict] | None = None,
) -> dict | None:
    """İstek bir kitaplık eylemine çevrilebiliyorsa onay bekleyen eylemi döndürür."""
    metin = sadelestir(message)
    adaylar = _adaylar(active_view_context, recent_books)
    seçim = _eylemi_sec(metin)
    if not seçim:
        return None
    raftaki = _raftan_sec(metin, library_books or [])
    gösterilen = {kitap["id"] for kitap in adaylar}
    if raftaki and raftaki["id"] not in gösterilen:
        if seçim[1].get("shelf") == "to_read" and not any(iz in metin for iz in OKUMA_LISTESI):
            return None
        kitap = raftaki
    else:
        kitap = _kitabi_sec(metin, adaylar)
    if not kitap:
        return None
    eylem, argümanlar, fiil = seçim
    return {
        "action_type": eylem,
        "book_id": kitap["id"],
        "book_title": kitap["title"],
        "arguments": argümanlar,
        "confirmation": f"{kitap['title']} {fiil}. Onaylıyor musun?",
        "_book": kitap,
    }
