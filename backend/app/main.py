import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from urllib.request import urlopen

from pydantic import EmailStr, TypeAdapter

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

from app.auth.security import hash_password, verify_password
from app.config import settings
from app.database import engine
from app.crud.user import default_username
from app.models.user import User
from app.routers import admin, analytics, auth, exercises, meals, sessions, workout_sets


def sync_super_admin() -> None:
    email = (settings.superadmin_email or "").strip().lower()
    password = settings.superadmin_password
    if not email and not password:
        return
    if not email or not password or not 8 <= len(password.encode()) <= 72:
        raise RuntimeError("Set SUPERADMIN_EMAIL and an 8–72 byte SUPERADMIN_PASSWORD")

    email = TypeAdapter(EmailStr).validate_python(email).lower()
    with Session(engine) as session:
        protected = session.exec(select(User).where(User.is_superadmin)).first()
        if protected and protected.email != email:
            raise RuntimeError("Configured email differs from existing superadmin")
        user = session.exec(select(User).where(User.email == email)).first()
        if user is None:
            user = User(email=email, username=default_username(session, email), hashed_password=hash_password(password))
        elif not verify_password(password, user.hashed_password):
            if not user.is_superadmin:
                raise RuntimeError("Existing account password differs. Refusing automatic promotion.")
            user.hashed_password = hash_password(password)
        elif user.is_admin and user.is_superadmin:
            return

        user.is_admin = True
        user.is_superadmin = True
        session.add(user)
        session.commit()


def ping_backend(url: str) -> None:
    with urlopen(url, timeout=10) as response:
        response.read(256)


async def keep_render_awake(url: str) -> None:
    interval = 5 * 60
    delay = interval
    while True:
        await asyncio.sleep(delay)
        try:
            await asyncio.to_thread(ping_backend, url)
            delay = interval
        except OSError:
            logging.getLogger(__name__).warning("Render keep-alive request failed")
            delay = 30


@asynccontextmanager
async def lifespan(app: FastAPI):
    sync_super_admin()
    public_url = os.getenv("RENDER_EXTERNAL_URL")
    if not public_url:
        yield
        return
    task = asyncio.create_task(keep_render_awake(public_url.rstrip("/") + "/"))
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(
    title="Gym Tracker API",
    version="0.0.1",
    lifespan=lifespan,
)


@app.get("/")
def root():
    return {"message": "Welcome to Gym Tracker v0.0.1"}


origins = [
    "https://gym-tracker-1-0q0c.onrender.com",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
if getattr(settings, "cors_origins_list", None):
    for origin in settings.cors_origins_list:
        if origin not in origins:
            origins.append(origin)
if settings.ENV != "production":
    origins.append("null")

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(exercises.router, prefix="/api/v1/exercises", tags=["exercises"])
app.include_router(sessions.router, prefix="/api/v1/sessions", tags=["sessions"])
app.include_router(workout_sets.router, prefix="/api/v1/workout-sets", tags=["workout-sets"])
app.include_router(analytics.router, prefix="/api/v1/analytics", tags=["analytics"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["admin"])
app.include_router(meals.router, prefix="/api/v1/meals", tags=["meals"])
