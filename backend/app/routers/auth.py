"""Feature-scoped HTTP routes extracted from the application composition root."""
from fastapi import APIRouter
import logging

from app.services.reading.gamification import BADGE_RULES, level_for_xp


from app.services.common import security_events
from app.runtime import *  # noqa: F403 - explicit shared runtime boundary
from app.supabase_repository import SupabaseRequestError
from app.services.common.security import EmailSendGuard, LoginGuard

router = APIRouter()
email_guard = EmailSendGuard(settings.redis_url, settings.redis_key_prefix)
login_guard = LoginGuard(settings.redis_url, settings.redis_key_prefix)


def rate_limits_on() -> bool:
    return settings.rate_limit_enabled


def guard_login(request: Request, email: str) -> None:
    if not rate_limits_on():
        return
    try:
        allowed, _, retry = login_guard.check(email)
    except Exception as error:
        raise HTTPException(status_code=503, detail="Giriş geçici olarak kullanılamıyor.") from error
    if not allowed:
        security_events.kaydet(request, olay="login_throttled", karar="reddedildi",
                               sebep="hesap başına deneme sınırı", kimlik=email, sayac="login_throttled")
        raise HTTPException(status_code=429, detail="Çok fazla deneme yapıldı. Biraz bekleyip yeniden dene ya da parolanı sıfırla.",
                            headers={"Retry-After": str(retry)})


def guard_auth_email(email: str) -> None:
    if not settings.rate_limit_enabled:
        return
    try:
        allowed, _, retry = email_guard.check(email)
    except Exception as error:
        raise HTTPException(status_code=503, detail="E-posta hizmeti geçici olarak kullanılamıyor.") from error
    if not allowed:
        raise HTTPException(status_code=429, detail="E-posta istek sınırına ulaşıldı. Lütfen daha sonra deneyin.",
                            headers={"Retry-After": str(retry)})


def public_account(user: dict) -> dict:
    return {key: value for key, value in user.items() if key in {
        "id", "display_name", "email", "created_at", "app_role", "is_verified", "verification_label",
    }}


@router.post("/users", status_code=201)
def create_user(payload: UserCreate) -> dict:
    """Compatibility endpoint for the pre-auth local user flow."""
    if settings.app_environment not in {"development", "test"} or settings.data_backend != "sqlite":
        raise HTTPException(status_code=404, detail="Bulunamadı.")
    return repository.create_user(payload.display_name)


@router.get("/users/{user_id}/profile")
def user_profile(user_id: str, request: Request, response: Response) -> dict:
    session = current_session(request, response)
    if session["user"]["id"] != user_id:
        raise HTTPException(status_code=403, detail="Başka bir kullanıcının profili görüntülenemez.")
    try:
        return repository.user_profile(user_id, access_token=session["access_token"])
    except KeyError as error:
        raise HTTPException(status_code=404, detail=error.args[0]) from error
@router.post("/auth/register", status_code=201)
def register(payload: RegisterRequest, request: Request, response: Response) -> dict:
    if not settings.allow_registration:
        raise HTTPException(status_code=403, detail="Yeni kayıtlar şu anda davetle açılıyor.")
    guard_auth_email(payload.email)
    try:
        session = repository.open_registration_session(payload.display_name, payload.email, payload.password)
    except ValueError as error:
        # Üst katmanın metni "bu e-posta zaten kayıtlı" diyebiliyordu; bu,
        # bir adresin sistemde olup olmadığını deneyerek öğrenmeye yarar.
        # Parola sıfırlama yanıtı zaten tarafsız, kayıt da öyle olmalı.
        security_events.kaydet(
            request, olay="registration_rejected", karar="reddedildi",
            sebep=str(error)[:120], kimlik=payload.email,
        )
        raise HTTPException(
            status_code=409,
            detail="Kayıt tamamlanamadı. Bilgileri kontrol edip yeniden deneyin; "
                   "hesabın varsa parolanı sıfırlayabilirsin.",
        ) from error
    if session.get("access_token"):
        deliver_session(request, response, session)
    return {
        **public_account(session["user"]),
        "email_confirmation_required": session.get("email_confirmation_required", False),
    }


@router.post("/auth/login")
def login(payload: LoginRequest, request: Request, response: Response) -> dict:
    guard_login(request, payload.email)
    try:
        session = repository.open_login_session(payload.email, payload.password)
    except ValueError as error:
        # Alt katmanın metni "kullanıcı bulunamadı" ile "parola hatalı"yı
        # ayırabiliyordu; bu ayrım, bir adresin kayıtlı olup olmadığını
        # deneyerek öğrenmeye yarar. İki durum da aynı yanıtı verir.
        security_events.kaydet(
            request, olay="auth_failed", karar="reddedildi",
            sebep="kimlik bilgileri eşleşmedi", kimlik=payload.email,
            sayac="auth_failed",
        )
        raise HTTPException(status_code=401, detail="E-posta veya parola hatalı.") from error
    except SupabaseRequestError as error:
        if error.status_code in {400, 401, 422}:
            security_events.kaydet(
                request, olay="auth_failed", karar="reddedildi",
                sebep="kimlik bilgileri eşleşmedi", kimlik=payload.email,
                sayac="auth_failed",
            )
            raise HTTPException(status_code=401, detail="E-posta veya parola hatalı.") from error
        raise
    deliver_session(request, response, session)
    return public_account(session["user"])


@router.post("/auth/password/forgot", status_code=202)
def forgot_password(payload: PasswordRecoveryRequest) -> dict:
    guard_auth_email(payload.email)
    repository.request_password_reset(payload.email, settings.recovery_redirect_url)
    return {"message": "Hesap mevcutsa parola sıfırlama bağlantısı e-posta adresine gönderildi."}


@router.post("/auth/password/reset")
def reset_password(payload: PasswordResetRequest) -> dict:
    try:
        repository.reset_password(payload.recovery_token, payload.new_password)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except SupabaseRequestError as error:
        if error.status_code in {401, 403, 404}:
            raise HTTPException(status_code=400, detail="Bağlantı geçersiz veya süresi dolmuş. Yeni bir davet ya da parola sıfırlama bağlantısı isteyin.") from error
        raise
    return {"message": "Parolan güncellendi. Yeni parolanla giriş yapabilirsin."}


@router.post("/auth/confirmation/resend", status_code=202)
def resend_confirmation(payload: ConfirmationResendRequest) -> dict:
    guard_auth_email(payload.email)
    repository.resend_confirmation(payload.email)
    return {"message": "Hesap mevcutsa doğrulama e-postası yeniden gönderildi."}


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response) -> Response:
    repository.close_session(*session_tokens(request))
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    response.status_code = 204
    return response


@router.get("/auth/me")
def auth_me(request: Request, response: Response) -> dict:
    return public_account(current_session(request, response)["user"])


#: Rozet özeti okunamadığında arayüzün beklediği en küçük geçerli şekil.
#: Alanlar eksik gelirse kabuk çizim sırasında patlar, bu yüzden hepsi var.
BOS_OYUNLASTIRMA = {
    "xp": 0,
    "level": level_for_xp(0),
    "earned_count": 0,
    "total_badges": len(BADGE_RULES),
    "showcase": [],
    "badges": [],
    "stats": {},
}


def _isteğe_bagli(ad: str, yukle, varsayilan):
    """İkincil bölümü yükler; düşerse uygulamayı kapatmak yerine boş bırakır.

    Bootstrap uygulamanın açılış isteğidir: düşerse arayüz oturumu yok sayıp
    kullanıcıyı giriş sayfasına geri atar. Eksik bir veritabanı sütunu yüzünden
    rozet özeti okunamadığında bütün uygulamanın kullanılamaz hâle gelmesi
    bundan oldu. Kabuğun çizilmesi için şart olmayan bölümler artık kendi
    başlarına düşer.
    """
    try:
        return yukle()
    except Exception:
        logging.getLogger(__name__).warning("bootstrap_section_failed section=%s", ad, exc_info=True)
        return varsayilan


@router.get("/me/bootstrap")
def bootstrap_me(request: Request, response: Response) -> dict:
    """Resolve auth once and return only the data required to paint the app shell."""
    session = current_session(request, response)
    user_id, token = session["user"]["id"], session["access_token"]
    # Kimlik, profil ve tercihler olmadan kabuk çizilemez: onlar düşerse istek
    # de düşer. Rozetler ve bildirimler ikincildir.
    gorev = {
        "user": public_account(session["user"]),
        "profile": repository.user_profile(user_id, token),
        "preferences": repository.user_preferences(user_id, token),
        "gamification": _isteğe_bagli(
            "gamification", lambda: repository.gamification_summary(user_id, token),
            BOS_OYUNLASTIRMA),
        "notifications": _isteğe_bagli(
            "notifications", lambda: repository.list_notifications(user_id, token), []),
    }
    return gorev


@router.delete("/me/account", status_code=204)
def delete_my_account(request: Request, response: Response) -> Response:
    session = current_session(request, response)
    repository.audit(session["user"]["id"], "account.delete", "user", session["user"]["id"],
                     request_id=request.headers.get("x-request-id"), access_token=session["access_token"])
    repository.delete_user_account(session["user"]["id"], session["access_token"])
    response.delete_cookie(ACCESS_COOKIE)
    response.delete_cookie(REFRESH_COOKIE)
    response.status_code = 204
    return response


@router.get("/me/data-export")
def export_my_data(request: Request, response: Response) -> Response:
    session = current_session(request, response)
    payload = repository.export_user_data(
        session["user"]["id"], session["access_token"]
    )
    body = json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    export = Response(
        content=body.encode("utf-8"),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=mihenk-verilerim.json"},
    )
    # Keep a refreshed session (cookies or mobile token headers) set on the injected response.
    for key, value in response.raw_headers:
        if key.lower() in {b"set-cookie", b"x-session-access-token", b"x-session-refresh-token", b"cache-control"}:
            export.raw_headers.append((key, value))
    return export


@router.get("/me/profile")
def my_profile(request: Request, response: Response) -> dict:
    session = current_session(request, response)
    return repository.user_profile(session["user"]["id"], access_token=session["access_token"])


@router.get("/me/preferences")
def my_preferences(request: Request, response: Response) -> dict:
    session = current_session(request, response)
    return repository.user_preferences(
        session["user"]["id"], access_token=session["access_token"]
    )


@router.put("/me/preferences")
def update_my_preferences(
    payload: UserPreferencesUpsert, request: Request, response: Response
) -> dict:
    session = current_session(request, response)
    try:
        return repository.upsert_user_preferences(
            session["user"]["id"],
            **payload.model_dump(),
            access_token=session["access_token"],
        )
    except KeyError as error:
        raise HTTPException(status_code=404, detail=error.args[0]) from error
