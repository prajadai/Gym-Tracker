from time import perf_counter
from contextlib import asynccontextmanager

from pydantic import EmailStr, TypeAdapter

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select

from app.auth.security import hash_password, verify_password
from app.config import settings
from app import monitoring
from app.database import engine, query_times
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    sync_super_admin()
    yield


app = FastAPI(
    title="Gym Tracker API",
    version="0.0.1",
    lifespan=lifespan,
)


@app.middleware("http")
async def measure_request(request, call_next):
    start = perf_counter()
    times = []
    token = query_times.set(times)
    first_login = monitoring.last_login is None
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
    finally:
        query_times.reset(token)
        monitoring.record(request.url.path, request.method, status, perf_counter()-start,
                          request.headers.get("x-queue-age-seconds"))
    if request.url.path == "/api/v1/auth/login":
        response.headers["X-Login-Cohort"] = "first" if first_login else "warm"
    response.headers["Server-Timing"] = (
        f"app;dur={(perf_counter()-start)*1000:.1f}, db;dur={sum(times)*1000:.1f}"
    )
    return response


@app.get("/health/summary")
def health_summary():
    return monitoring.summary()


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
    expose_headers=["Server-Timing", "X-Login-Cohort"],
)

app.include_router(auth.router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(exercises.router, prefix="/api/v1/exercises", tags=["exercises"])
app.include_router(sessions.router, prefix="/api/v1/sessions", tags=["sessions"])
app.include_router(workout_sets.router, prefix="/api/v1/workout-sets", tags=["workout-sets"])
app.include_router(analytics.router, prefix="/api/v1/analytics", tags=["analytics"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["admin"])
app.include_router(meals.router, prefix="/api/v1/meals", tags=["meals"])
