"""Göçü yapılmamış sütunları açılışta yakalar.

Aynı hata üç kez yaşandı: kod canlıya çıkıyor, veritabanı göçü elle
çalıştırılmayı bekliyor ve arada her istek anlamsız bir "veri hizmeti
isteği tamamlayamadı" hatasıyla düşüyor. Sebebi bulmak her seferinde
günlükleri okumayı gerektirdi.

Burada beklenen sütunlar tek bir yerde yazılı. Açılışta eksik olan varsa
günlüğe hangi göç dosyasının çalıştırılması gerektiği yazılır ve `/ready`
hazır değil der; böylece sebep aranmaz, okunur.

Yeni bir göç eklerken buraya da bir satır eklenir. Satır eklenmezse koruma
o göç için çalışmaz; testler bunu hatırlatır.
"""
from dataclasses import dataclass
import logging


@dataclass(frozen=True)
class SutunBeklentisi:
    table: str
    column: str
    migration: str
    #: SQLite tarafında ad farklıysa yazılır. JSON sütunları iki depoda ayrı
    #: adlandırılıyor; aynı ad varsayılırsa koruma olmayan sütunu arar.
    sqlite_column: str | None = None

    def ad(self, sqlite: bool) -> str:
        return (self.sqlite_column or self.column) if sqlite else self.column


BEKLENEN_SUTUNLAR: tuple[SutunBeklentisi, ...] = (
    SutunBeklentisi("user_books", "abandonment_reason", "supabase_abandoned_shelf_fix.sql"),
    SutunBeklentisi("chat_messages", "sources", "supabase_chat_sources.sql",
                    sqlite_column="sources_json"),
    SutunBeklentisi("user_badges", "celebrated_at", "supabase_badge_celebration.sql"),
)


def eksik_sutunlari_bul(repository, sqlite: bool = False) -> list[SutunBeklentisi]:
    """Deponun desteklediği durumda eksik sütunları döndürür.

    Depo bu denetimi sunmuyorsa boş liste döner: koruma yokluğu, uygulamanın
    açılmamasına sebep olmamalı.
    """
    denetle = getattr(repository, "missing_columns", None)
    if not callable(denetle):
        return []
    istek: dict[str, list[str]] = {}
    for beklenti in BEKLENEN_SUTUNLAR:
        istek.setdefault(beklenti.table, []).append(beklenti.ad(sqlite))
    try:
        eksik = denetle(istek)
    except Exception:
        # Denetimin kendisi düşerse uygulama yine açılır; hazır olma durumu
        # bu yüzden kapatılmaz.
        logging.getLogger(__name__).warning("schema_guard_check_failed", exc_info=True)
        return []
    return [b for b in BEKLENEN_SUTUNLAR if b.ad(sqlite) in eksik.get(b.table, [])]


def eksikleri_bildir(eksikler: list[SutunBeklentisi]) -> None:
    for beklenti in eksikler:
        logging.getLogger(__name__).error(
            "missing_column table=%s column=%s migration=backend/database/%s",
            beklenti.table, beklenti.column, beklenti.migration,
        )


def hazir_olmama_sebebi(eksikler: list[SutunBeklentisi]) -> str:
    gocler = sorted({beklenti.migration for beklenti in eksikler})
    return (
        "Veritabanı göçleri eksik. Çalıştırılması gerekenler: "
        + ", ".join(gocler)
    )
