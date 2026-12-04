"""Tek sağlayıcı düştüğünde asistanın sesini kesmeyen devretme zinciri.

Üretimde asistan edebiyat sorularına sürekli "edebiyat danışmanına ulaşamadım"
diye dönüyordu: yapılandırılmış tek sağlayıcı cevap vermediğinde devredecek
kimse yoktu, oysa ortamda ikinci sağlayıcının anahtarı da duruyordu. Zincir
birinciyi dener, `GeminiUnavailable` görürse sessizce ikinciye geçer; hepsi
düşerse hatayı yukarı taşır.
"""
from app.services.ai.gemini import GeminiUnavailable, GeminiYanitUretilemedi


class ExplainerChain:
    """Sağlayıcıları sırayla dener; arayüzü tek bir açıklayıcı gibidir."""

    def __init__(self, explainers) -> None:
        self.explainers = [item for item in explainers if item.enabled]
        self.enabled = bool(self.explainers)
        self.provider = "+".join(item.provider for item in self.explainers)
        self.model = self.explainers[0].model if self.explainers else ""

    async def explain(self, *args, **kwargs):
        return await self._ilk_calisan("explain", *args, **kwargs)

    async def answer_book_question(self, *args, **kwargs):
        return await self._ilk_calisan("answer_book_question", *args, **kwargs)

    async def _ilk_calisan(self, yontem: str, *args, **kwargs):
        if not self.explainers:
            raise GeminiUnavailable("Yapılandırılmış bir edebiyat sağlayıcısı yok.")
        son_hata: Exception | None = None
        aciklayici_hata: GeminiYanitUretilemedi | None = None
        for explainer in self.explainers:
            try:
                return await getattr(explainer, yontem)(*args, **kwargs)
            except GeminiYanitUretilemedi as error:
                # Sağlayıcıya ulaşıldı, model yanıt üretmedi. Sıradaki sağlayıcı
                # yine de denenir ama sebep saklanır: hepsi düşerse kullanıcıya
                # "ulaşamadım" değil, asıl sebep söylenmeli.
                son_hata = aciklayici_hata = error
            except GeminiUnavailable as error:
                son_hata = error
        if aciklayici_hata is not None:
            raise aciklayici_hata
        raise GeminiUnavailable(
            "Sıradaki edebiyat sağlayıcılarının hiçbirine ulaşılamadı."
        ) from son_hata
