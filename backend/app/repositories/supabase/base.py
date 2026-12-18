from __future__ import annotations

import re
from typing import Any, Iterable

import httpx


# PostgREST'te `or=(...)`, `and=(...)` ve `in.(...)` birer ifadedir: virgül ve
# parantez ayraç görevi görür. Kullanıcıdan gelen bir değer bu ifadelerin içine
# ham girerse filtreden çıkıp sorgunun anlamını değiştirebilir; en hafif hâliyle
# ayrıştırma hatası verip 400 döndürür.
#
# Bu yüzden değerler BİRLEŞTİRİLMEDEN ÖNCE doğrulanır. Birleşmiş dizgeyi
# doğrulamak işe yaramaz: enjekte edilen parça da yapısal olarak geçerli
# görünür, yani `x,user_id.neq.123` ile normal bir koşul ayırt edilemez.
_KIMLIK = re.compile(r"^[A-Za-z0-9_-]{1,100}$")
_SUTUN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")
# Arama kalıplarında boşluk, yüzde ve yıldız olabiliyor; ayraçlar olamaz.
_ARAMA = re.compile(r"^[^,()]{0,200}$")


class FiltreHatasi(ValueError):
    """Bir filtre değeri PostgREST ifadesine güvenle konulamıyor."""


def filtre_kimligi(deger: Any) -> str:
    """Tek bir kimliği ifade içine konulabilir hâle getirir."""
    metin = str(deger)
    if not _KIMLIK.match(metin):
        raise FiltreHatasi(f"Geçersiz filtre değeri: {metin[:40]!r}")
    return metin


def in_filtresi(degerler: Iterable[Any], *, disinda: bool = False) -> str:
    """`in.(a,b,c)` ifadesini her öğeyi doğrulayarak kurar."""
    ogeler = [filtre_kimligi(d) for d in degerler]
    onek = "not.in" if disinda else "in"
    return f"{onek}.({','.join(ogeler)})"


def or_filtresi(kosullar: Iterable[tuple[str, str, Any]]) -> str:
    """`(sutun.op.deger,...)` ifadesini her parçayı doğrulayarak kurar."""
    parcalar = []
    for sutun, islec, deger in kosullar:
        if not _SUTUN.match(sutun) or not islec.isalpha():
            raise FiltreHatasi(f"Geçersiz filtre koşulu: {sutun}.{islec}")
        metin = str(deger)
        # ilike/like kalıpları yıldız taşır; eşitlik koşulları kimlik olmalı.
        if islec in {"like", "ilike"}:
            if not _ARAMA.match(metin):
                raise FiltreHatasi("Arama kalıbında ayraç olamaz.")
        else:
            metin = filtre_kimligi(metin)
        parcalar.append(f"{sutun}.{islec}.{metin}")
    return f"({','.join(parcalar)})"



class SupabaseRequestError(RuntimeError):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


class SupabaseBase:
    """Supabase Auth ve Data API üzerinden çalışan repository adaptörü."""

    BOOK_COLUMNS = (
        "id,title,author,canonical_work_key,genre,publication_type,language,original_language,page_count,"
        "themes,character_traits,atmosphere,narrative_style,narrative_pace,description,quality_score,quality_flags,is_recommendable,"
        "source_name,source_url,cover_url,series_name,series_index,metadata_updated_at,rating_count,rating_average,popularity_score"
    )

    def __init__(self, url: str, publishable_key: str, secret_key: str = "") -> None:
        self.url = url.rstrip("/")
        self.publishable_key = publishable_key
        self.secret_key = secret_key
        self.client = httpx.Client(timeout=httpx.Timeout(20.0, connect=8.0))

    @property
    def backend_name(self) -> str:
        return "supabase"

    @staticmethod
    def _message(response: httpx.Response) -> str:
        try:
            payload = response.json()
        except ValueError:
            return "Supabase isteği tamamlanamadı."
        if isinstance(payload, dict):
            code = str(payload.get("code") or payload.get("error_code") or "")
            raw_message = str(
                payload.get("msg")
                or payload.get("message")
                or payload.get("error_description")
                or payload.get("error")
                or "Supabase isteği tamamlanamadı."
            )
            if response.status_code == 429 and (
                code == "over_email_send_rate_limit"
                or "email rate limit" in raw_message.casefold()
            ):
                return (
                    "E-posta gönderim sınırına ulaşıldı. Yeni kayıt isteği göndermeyin; "
                    "gelen kutusunu kontrol edin veya yaklaşık bir saat sonra tekrar deneyin."
                )
            if code == "email_address_invalid":
                return "Geçerli ve erişebildiğiniz gerçek bir e-posta adresi kullanın."
            if code in {"invalid_credentials", "invalid_grant"} or "invalid login credentials" in raw_message.casefold():
                return "E-posta veya parola hatalı."
            return raw_message
        return "Supabase isteği tamamlanamadı."

    @staticmethod
    def _filtreleri_dogrula(params: dict[str, Any] | None) -> None:
        """İkinci savunma katmanı: yardımcıları atlayan kodu da yakalar.

        Yardımcılar değerleri birleştirmeden doğruluyor; bu kontrol ise giden
        her isteğe bakıp kaba kaçışları (iç içe parantez, ayraç taşıyan öğe)
        durduruyor. Tek başına yeterli değil, yardımcıların yerini tutmaz.
        """
        for anahtar, deger in (params or {}).items():
            if not isinstance(deger, str):
                continue
            govde = None
            if anahtar in {"or", "and"} and deger.startswith("(") and deger.endswith(")"):
                govde = deger[1:-1]
            elif deger.startswith(("in.(", "not.in.(")) and deger.endswith(")"):
                govde = deger[deger.index("(") + 1:-1]
            if govde is None:
                continue
            if "(" in govde or ")" in govde:
                raise FiltreHatasi(f"Filtre ifadesinde iç içe parantez: {anahtar}")

    def _request(
        self,
        method: str,
        path: str,
        *,
        token: str | None = None,
        admin: bool = False,
        params: dict[str, Any] | None = None,
        json_body: Any = None,
        extra_headers: dict[str, str] | None = None,
        allow_statuses: set[int] | None = None,
    ) -> httpx.Response:
        key = self.secret_key if admin else self.publishable_key
        if admin and not key:
            raise SupabaseRequestError(
                "Bu işlem için döndürülmüş yeni bir SUPABASE_SECRET_KEY gereklidir.", 503
            )
        self._filtreleri_dogrula(params)
        headers = {"apikey": key, "Accept": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if extra_headers:
            headers.update(extra_headers)
        try:
            response = self.client.request(
                method,
                f"{self.url}{path}",
                params=params,
                json=json_body,
                headers=headers,
            )
        except httpx.HTTPError as error:
            raise SupabaseRequestError("Supabase sunucusuna ulaşılamadı.", 503) from error
        if not response.is_success and (not allow_statuses or response.status_code not in allow_statuses):
            raise SupabaseRequestError(self._message(response), response.status_code)
        return response

    def _safe_request_json(self, method: str, path: str, default: Any = None, **kwargs) -> Any:
        try:
            return self._request(method, path, **kwargs).json()
        except Exception:
            return default if default is not None else []

    @staticmethod
    def _user(user: dict, display_name: str | None = None) -> dict:
        metadata = user.get("user_metadata") or {}
        return {
            "id": user["id"],
            "display_name": display_name or metadata.get("display_name") or "Okur",
            "email": user.get("email", ""),
            "created_at": user.get("created_at"),
        }
    def _profile_name(self, user_id: str, token: str) -> str | None:
        response = self._request(
            "GET",
            "/rest/v1/profiles",
            token=token,
            params={"select": "display_name", "id": f"eq.{user_id}", "limit": 1},
        )
        rows = response.json()
        return rows[0]["display_name"] if rows else None

    def _auth_envelope(self, payload: dict, confirmation_required: bool = False) -> dict:
        user = payload.get("user") or {}
        access_token = payload.get("access_token")
        display_name = self._profile_name(user["id"], access_token) if access_token and user.get("id") else None
        return {
            "user": self._user(user, display_name),
            "access_token": access_token,
            "refresh_token": payload.get("refresh_token"),
            "email_confirmation_required": confirmation_required,
        }
