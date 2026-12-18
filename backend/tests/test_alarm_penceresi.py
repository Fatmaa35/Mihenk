"""Alarm eşiklerinin sönebildiğini ve doğru şeyi saydığını kanıtlar.

Eski hâlinde `supabase_errors` ömür boyu toplamdı ve her `SupabaseRequestError`
onu artırıyordu — süresi dolmuş bir oturumun 401'i dahil. Böylece sıradan
trafik eşiği aşıyor, alarm bir kez yandıktan sonra süreç yeniden başlayana
kadar sönmüyordu. Sönmeyen bir alarm kimsenin güvenmediği bir alarmdır.
"""

import time

from app.services.common.hata_yanitlari import supabase_hatasi_yaniti
from app.services.common.observability import MetricsRegistry
from app.repositories.supabase.base import SupabaseRequestError


def test_pencere_sayimi_eski_kovalari_saymaz() -> None:
    kayit = MetricsRegistry()
    for _ in range(9):
        kayit.increment("supabase_errors")
    assert kayit.window_count("supabase_errors", 15) == 9

    # Olayları pencerenin dışına taşı: alarm kendiliğinden sönmeli.
    simdi = int(time.time() // 60)
    kayit.windows["supabase_errors"] = {simdi - 40: 9}
    assert kayit.window_count("supabase_errors", 15) == 0
    # Ömür boyu toplam yerinde kalır; alarm için kullanılmaz.
    assert kayit.snapshot()["business"]["supabase_errors"] == 9


def test_omur_boyu_toplam_artmaya_devam_eder() -> None:
    kayit = MetricsRegistry()
    kayit.increment("supabase_errors", 3)
    kayit.increment("supabase_errors", 2)
    assert kayit.snapshot()["business"]["supabase_errors"] == 5


def _sayac(kayit, durum: int) -> dict:
    """Verilen Supabase durum koduyla hata yanıtını üretip sayaçları döndürür."""
    import app.services.common.hata_yanitlari as modul

    onceki = modul.metrics
    modul.metrics = kayit
    try:
        supabase_hatasi_yaniti(None, SupabaseRequestError("hata", durum))
    finally:
        modul.metrics = onceki
    return kayit.snapshot()["business"]


def test_istemci_kaynakli_hatalar_alarm_sayacina_girmez() -> None:
    # 401 süresi dolmuş oturum, 409 yinelenen kayıt, 429 hız sınırı: üçü de
    # normal kullanımın parçası ve kritik alarmı tetiklememeli.
    for durum in (401, 403, 409, 429):
        kayit = MetricsRegistry()
        business = _sayac(kayit, durum)
        assert business.get("supabase_errors", 0) == 0, durum
        assert business.get("supabase_client_errors", 0) == 1, durum


def test_sunucu_arizasi_alarm_sayacina_girer() -> None:
    for durum in (500, 502, 503):
        kayit = MetricsRegistry()
        business = _sayac(kayit, durum)
        assert business.get("supabase_errors", 0) == 1, durum
        assert business.get("supabase_client_errors", 0) == 0, durum


def test_yanit_durumu_degismedi() -> None:
    # Sayaç değişikliği kullanıcıya dönen durumu etkilememeli.
    kayit = MetricsRegistry()
    import app.services.common.hata_yanitlari as modul

    onceki = modul.metrics
    modul.metrics = kayit
    try:
        assert supabase_hatasi_yaniti(None, SupabaseRequestError("x", 401)).status_code == 401
        assert supabase_hatasi_yaniti(None, SupabaseRequestError("x", 404)).status_code == 502
    finally:
        modul.metrics = onceki
