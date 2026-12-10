"""Güvenlikle ilgili kararların tek kayıt yeri.

OWASP A09, erişim reddi ve kimlik doğrulama olaylarının kayda geçmesini
ister: hangi istek, kim, nereden, hangi uç nokta, hangi karar. Bu kayıtlar
şimdiye kadar tutulmuyordu, yani bir hesaba karşı tekrarlanan deneme ya da
bir kullanıcının yetkisi olmayan uç noktaları taraması görünmüyordu.

Üç kural burada zorunlu:

1. Hassas veri kayda girmez. E-posta adresi kaydın içine yazılmaz; yerine
   kısa bir özet damgası konur. Aynı adres hep aynı damgayı aldığı için
   "aynı hesaba on deneme" sayılabilir, ama kayıttan adres okunamaz.
2. Kayıt, isteğin kimliğini taşır. Kullanıcıya dönen genel hata mesajıyla
   kayıttaki ayrıntıyı birbirine bağlayan şey bu kimliktir.
3. Kaydın kendisi hiçbir isteği düşürmez. Günlükleme bir yan iştir; burada
   çıkan hata, asıl işlemi bozmamalıdır.
"""
from hashlib import sha256
import logging

from app.services.common.observability import metrics, recent_events

_logger = logging.getLogger("mihenk.security")

#: Tekrarlanan denemeyi sayılabilir kılan, ama adresi açık etmeyen damga.
DAMGA_UZUNLUGU = 12


def kimlik_damgasi(deger: str) -> str:
    """E-posta gibi bir kimliği kayda uygun, geri döndürülemez damgaya çevirir."""
    return sha256(deger.strip().casefold().encode("utf-8")).hexdigest()[:DAMGA_UZUNLUGU]


def istemci_adresi(request) -> str:
    client = getattr(request, "client", None)
    return getattr(client, "host", None) or "bilinmiyor"


def kaydet(request, *, olay: str, karar: str, sebep: str = "",
           user_id: str | None = None, kimlik: str | None = None,
           sayac: str | None = None) -> None:
    """Güvenlik olayını hem günlüğe hem olay akışına yazar.

    `kimlik` verilirse damgalanarak yazılır; ham değer hiçbir yere gitmez.
    """
    try:
        kayit = {
            "level": "warning",
            "event_type": olay,
            "request_id": getattr(getattr(request, "state", None), "request_id", None),
            "method": getattr(request, "method", None),
            "route": getattr(getattr(request, "url", None), "path", None),
            "source_ip": istemci_adresi(request),
            "decision": karar,
        }
        if sebep:
            kayit["reason"] = sebep
        if user_id:
            kayit["user_id"] = user_id
        if kimlik:
            kayit["identity"] = kimlik_damgasi(kimlik)
        recent_events.add(kayit)
        _logger.warning("%s %s", olay, kayit)
        if sayac:
            metrics.increment(sayac)
    except Exception:  # pragma: no cover - günlükleme asıl işlemi bozmamalı
        _logger.exception("security_event_kaydedilemedi olay=%s", olay)
