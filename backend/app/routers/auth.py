import hashlib
import secrets
import time
from fastapi import BackgroundTasks
from sqlalchemy import update
from sqlmodel import select
from app.auth.security import hash_password
from app.services.recovery_email import send_reset_email
from app.schemas.user import RecoveryRequest, ResetPassword
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from limits import parse
from limits.storage import MemoryStorage
from limits.strategies import FixedWindowRateLimiter
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from app.auth.dependencies import get_current_admin
from app.auth.security import verify_password, create_access_token
from app.config import settings
from app.crud import user as user_crud
from app.database import get_session
from app.models.user import User
from app.schemas.user import UserCreate, UserRead

router = APIRouter()
storage = MemoryStorage()
limiter = FixedWindowRateLimiter(storage)


def throttle(request: Request):
    key = request.client.host if request.client else "unknown"
    limit = "10/minute" if request.url.path.endswith("/login") else "5/minute"
    if not limiter.hit(parse(limit), key, request.url.path):
        raise HTTPException(429, "Too many attempts. Try again in a minute.",
                            headers={"Retry-After": "60"})


def create_account(db: Session, data: UserCreate, *, admin=False):
    reserved = (settings.superadmin_email or "").strip().lower()
    if data.email == reserved or user_crud.get_user_by_email(db, data.email):
        raise HTTPException(400, "Email already registered")
    try:
        return user_crud.create_user(db, data, admin=admin)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email already registered")


@router.post("/register", response_model=UserRead, dependencies=[Depends(throttle)])
def register(user_in: UserCreate, db: Session = Depends(get_session)):
    return create_account(db, user_in)


@router.post("/login", dependencies=[Depends(throttle)])
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_session)):
    user = user_crud.get_user_by_email(db, form_data.username.strip().lower())
    if (not user or len(form_data.password.encode()) > 72
            or not verify_password(form_data.password, user.hashed_password)):
        raise HTTPException(401, "Incorrect email or password")
    token = create_access_token(data={"sub": str(user.id), "is_admin": user.is_admin, "v": user.auth_version})
    return {"access_token": token, "token_type": "bearer"}


@router.post("/register-admin", response_model=UserRead, dependencies=[Depends(throttle)])
def register_admin(payload: UserCreate, db: Session = Depends(get_session),
                   actor: User = Depends(get_current_admin)):
    if not actor.is_superadmin:
        raise HTTPException(403, "Superadmin privileges required")
    return create_account(db, payload, admin=True)


@router.post("/forgot-password", dependencies=[Depends(throttle)])
def forgot_password(payload: RecoveryRequest, tasks: BackgroundTasks, db: Session = Depends(get_session)):
    if not settings.SMTP_HOST or not settings.SMTP_FROM:
        raise HTTPException(503, "Password recovery email is not configured.")
    user = user_crud.get_user_by_email(db, payload.email.lower())
    if user and not user.is_superadmin:
        token = secrets.token_urlsafe(32)
        user.reset_digest = hashlib.sha256(token.encode()).hexdigest()
        user.reset_expires = int(time.time()) + 900
        db.commit()
        tasks.add_task(send_reset_email, user.email, token)
    return {"detail": "If this account supports email recovery, a reset link will arrive shortly."}


@router.post("/reset-password", dependencies=[Depends(throttle)])
def reset_password(payload: ResetPassword, db: Session = Depends(get_session)):
    digest = hashlib.sha256(payload.token.encode()).hexdigest()
    valid = (User.reset_digest == digest, User.reset_expires > int(time.time()), User.is_superadmin.is_(False))
    invalid = HTTPException(400, "This reset link is invalid or expired. Request a new one.")
    if db.exec(select(User.id).where(*valid)).first() is None:
        raise invalid
    result = db.execute(update(User).where(*valid).values(
        hashed_password=hash_password(payload.password), reset_digest=None, reset_expires=None,
        auth_version=User.auth_version + 1))
    if not result.rowcount:
        db.rollback()
        raise invalid
    db.commit()
    return {"detail": "Password updated. Log in with your new password."}
