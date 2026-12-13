from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    superadmin_email: str | None = None
    superadmin_password: str | None = None


    RESET_FRONTEND_URL: str = "http://localhost:5173"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_FROM: str = ""
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""

    APP_NAME: str = "NextRep API"
    ENV: str = "development"

    ACCESS_SECRET_KEY: str = Field(min_length=1)
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    database_url: str = "sqlite:///./nextrep.db"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    ML_MODEL_PATH: str = "app/artifacts/nextrep_coach.joblib"
    ML_MIN_SESSIONS: int = 5

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()