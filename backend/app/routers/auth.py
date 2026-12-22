from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from limits import parse
from limits.storage import MemoryStorage
from limits.strategies import FixedWindowRateLimiter
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from app.auth.dependencies import get_current_admin, get_current_user
from app.auth.security import verify_password, create_access_token
from app.config import settings
from app.crud import user as user_crud
from app.database import get_session
import hashlib
import secrets
import time
from pydantic import BaseModel
from app.models.user import User, LoginSession
from app.schemas.user import CodeCheck, Registration, SignupEmail, UserCreate, UserRead
from app.services.signup_codes import consume_verification, issue_code, verify_code

router = APIRouter()
storage = MemoryStorage()
limiter = FixedWindowRateLimiter(storage)


def throttle(request: Request):
    key = request.client.host if request.client else "unknown"
    limit = "10/minute" if request.url.path.endswith("/login") else "5/minute"
    if not limiter.hit(parse(limit), key, request.url.path):
        raise HTTPException(429, "Too many attempts. Try again in a minute.",
                            headers={"Retry-After": "60"})


def check_available(db: Session, email: str):
    reserved = (settings.superadmin_email or "").strip().lower()
    if email == reserved or user_crud.get_user_by_email(db, email):
        raise HTTPException(400, "Email already registered")



def create_account(db: Session, data: UserCreate, *, username: str, admin=False):
    try:
        return user_crud.create_user(db, data, username=username, admin=admin)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email or username already registered")


@router.post("/signup-code", status_code=204, dependencies=[Depends(throttle)])
def signup_code(data: SignupEmail, db: Session = Depends(get_session)):
    check_available(db, data.email)
    issue_code(db, data.email)


@router.post("/verify-code", dependencies=[Depends(throttle)])
def verify_signup(data: CodeCheck, db: Session = Depends(get_session)):
    check_available(db, data.email)
    return {"verification_token": verify_code(db, data.email, data.code)}


@router.get("/me")
def profile(user: User = Depends(get_current_user)):
    return {"username": user.username}


@router.post("/register", response_model=UserRead, dependencies=[Depends(throttle)])
def register(user_in: Registration, db: Session = Depends(get_session)):
    check_available(db, user_in.email)
    consume_verification(db, user_in.email, user_in.verification_token)
    if user_crud.username_taken(db, user_in.username):
        db.rollback()
        raise HTTPException(409, "Username already taken. Choose another.")
    return create_account(db, user_in, username=user_in.username)


@router.post("/login", dependencies=[Depends(throttle)])
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_session)):
    user = user_crud.get_user_by_email(db, form_data.username.strip().lower())
    if (not user or len(form_data.password.encode()) > 72
            or not verify_password(form_data.password, user.hashed_password)):
        raise HTTPException(401, "Incorrect email or password")
    secret = secrets.token_urlsafe(48)
    db.add(LoginSession(digest=hashlib.sha256(secret.encode()).hexdigest(), user_id=user.id,
                        version=user.auth_version, expires=int(time.time()) + 30 * 86400))
    db.commit()
    return {**access_for(user), "refresh_token": secret}


class RefreshRequest(BaseModel):
    refresh_token: str


@router.post("/refresh")
def refresh(data: RefreshRequest, db: Session = Depends(get_session)):
    session = db.get(LoginSession, hashlib.sha256(data.refresh_token.encode()).hexdigest())
    user = db.get(User, session.user_id) if session else None
    if not user or session.expires <= time.time() or session.version != user.auth_version:
        raise HTTPException(401, "Session expired")
    return access_for(user)


@router.post("/logout", status_code=204)
def logout(data: RefreshRequest, db: Session = Depends(get_session)):
    session = db.get(LoginSession, hashlib.sha256(data.refresh_token.encode()).hexdigest())
    if session:
        db.delete(session)
        db.commit()


def access_for(user):
    token = create_access_token(data={"sub": str(user.id), "is_admin": user.is_admin, "v": user.auth_version})
    return {"access_token": token, "token_type": "bearer"}


@router.post("/register-admin", response_model=UserRead, dependencies=[Depends(throttle)])
def register_admin(payload: UserCreate, db: Session = Depends(get_session),
                   actor: User = Depends(get_current_admin)):
    if not actor.is_superadmin:
        raise HTTPException(403, "Superadmin privileges required")
    check_available(db, payload.email)
    return create_account(db, payload, username=user_crud.default_username(db, payload.email), admin=True)
