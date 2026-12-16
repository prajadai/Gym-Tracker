import hmac
import json
import secrets
import time
from urllib.request import Request, urlopen

from fastapi import HTTPException
from sqlalchemy import delete, text, update
from sqlmodel import Session

from app.config import settings
from app.models.user import SignupCode

LIFETIME = 600
RESEND_DELAY = 60
MAX_ATTEMPTS = 5


def digest(value: str) -> str:
    return hmac.digest(settings.ACCESS_SECRET_KEY.encode(), value.encode(), "sha256").hex()


def send_email(email: str, code: str):
    payload = {
        "from": settings.verification_from,
        "to": [email],
        "subject": "Verify your NextRep account",
        "text": f"Your NextRep signup code is {code}. It expires in 10 minutes. "
                "If you didn't request this code, you can ignore this email.",
    }
    request = Request("https://api.resend.com/emails", data=json.dumps(payload).encode(),
                      headers={"Authorization": f"Bearer {settings.resend_api_key}",
                               "Content-Type": "application/json", "User-Agent": "NextRep/1.0"})
    with urlopen(request, timeout=10) as response:
        if not 200 <= response.status < 300:
            raise OSError("Email delivery failed")


def issue_code(db: Session, email: str):
    if not settings.resend_api_key or not settings.verification_from:
        raise HTTPException(503, "Signups are temporarily unavailable. Email delivery needs configuration.")
    now = int(time.time())
    key = digest("signup:" + email)
    code = f"{secrets.randbelow(1_000_000):06d}"
    hashed = digest(f"{key}:{code}")
    db.execute(delete(SignupCode).where(SignupCode.sent_at <= now - LIFETIME))
    result = db.execute(text("""
        INSERT INTO signupcode (email_key, digest, sent_at, attempts)
        VALUES (:key, :digest, :now, 0)
        ON CONFLICT (email_key) DO UPDATE SET
            digest = excluded.digest, sent_at = excluded.sent_at, attempts = 0
        WHERE signupcode.sent_at <= :cutoff
        RETURNING email_key
    """), {"key": key, "digest": hashed, "now": now, "cutoff": now - RESEND_DELAY})
    if result.scalar_one_or_none() is None:
        db.rollback()
        raise HTTPException(429, "Wait one minute before requesting another code.")
    db.commit()
    try:
        send_email(email, code)
    except OSError as exc:
        db.execute(delete(SignupCode).where(SignupCode.email_key == key, SignupCode.digest == hashed))
        db.commit()
        raise HTTPException(503, "Could not send a verification email. Please try again.") from exc


def verify_code(db: Session, email: str, code: str):
    key = digest("signup:" + email)
    # Count guesses atomically, then exchange the OTP for a single-use setup token.
    result = db.execute(update(SignupCode).where(
        SignupCode.email_key == key, SignupCode.sent_at > int(time.time()) - LIFETIME,
        SignupCode.attempts < MAX_ATTEMPTS,
    ).values(attempts=SignupCode.attempts + 1).returning(SignupCode.digest))
    expected = result.scalar_one_or_none()
    if expected is None or not hmac.compare_digest(expected, digest(f"{key}:{code}")):
        db.commit()
        raise HTTPException(400, "Invalid or expired code. Request a new code after five attempts.")
    token = secrets.token_urlsafe(32)
    db.execute(update(SignupCode).where(SignupCode.email_key == key).values(
        digest=digest(f"setup:{key}:{token}"), attempts=MAX_ATTEMPTS, sent_at=int(time.time()),
    ))
    db.commit()
    return token


def consume_verification(db: Session, email: str, token: str):
    key = digest("signup:" + email)
    # The account insert commits this deletion. A username conflict rolls both back.
    result = db.execute(delete(SignupCode).where(
        SignupCode.email_key == key,
        SignupCode.digest == digest(f"setup:{key}:{token}"),
        SignupCode.sent_at > int(time.time()) - LIFETIME,
    ).returning(SignupCode.email_key))
    if result.scalar_one_or_none() is None:
        raise HTTPException(403, "Verification expired or invalid. Request a new email code.")
