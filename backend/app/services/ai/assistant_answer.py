"""Yanıt metni ile kaynaklarını birlikte taşıyan dönüş tipi.

Açıklanabilirlik için asistanın web'e bakıp baktığı, baktıysa nereye baktığı
yanıttan ayrılamaz: metin bir yerde, kaynaklar başka yerde taşınırsa ikisi
kolayca birbirinden kopar. `AssistantAnswer` bir `str` olduğu için metni
bekleyen her çağrı noktası değişmeden çalışır; kaynaklar yanında gezer.
"""
from urllib.parse import urlsplit

#: Kaynak adresleri modelin çıktısından gelir, yani güvenilmez girdidir ve
#: arayüzde tıklanabilir bağlantı olarak çizilir. javascript: ya da data: bir
#: adres, kullanıcı tıkladığında sayfanın kendi kökeninde kod çalıştırabilir.
#: Bu yüzden yalnızca gezilebilir iki şemaya izin verilir.
IZINLI_SEMALAR = ("http", "https")


class AssistantAnswer(str):
    __slots__ = ("sources",)

    def __new__(cls, text: str, sources: list[dict] | None = None) -> "AssistantAnswer":
        answer = super().__new__(cls, text)
        answer.sources = list(sources or [])
        return answer


def kaynaklari_cikar(response) -> list[dict]:
    """Gemini yanıtındaki arama dayanaklarını başlık + adres listesine indirir.

    Aynı adres birden fazla dayanakta görünebilir; tekilleştirilir. Başlığı
    olmayan kaynağa alan adı başlık yapılır, çünkü arayüzde boş bağlantı
    kullanıcıya hiçbir şey anlatmaz.
    """
    kaynaklar: list[dict] = []
    gorulen: set[str] = set()
    for candidate in getattr(response, "candidates", None) or []:
        metadata = getattr(candidate, "grounding_metadata", None)
        for chunk in getattr(metadata, "grounding_chunks", None) or []:
            web = getattr(chunk, "web", None)
            url = (getattr(web, "uri", "") or "").strip()
            if not url or url in gorulen:
                continue
            try:
                parcalar = urlsplit(url)
            except ValueError:
                continue
            if parcalar.scheme.lower() not in IZINLI_SEMALAR or not parcalar.hostname:
                continue
            gorulen.add(url)
            domain = (getattr(web, "domain", "") or parcalar.hostname or "").strip()
            kaynaklar.append({
                "title": (getattr(web, "title", "") or domain or url).strip(),
                "url": url,
                "domain": domain or None,
            })
    return kaynaklar
