import datetime
from typing import Optional, TYPE_CHECKING
from sqlalchemy import CheckConstraint, Index, text, false
from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from app.models.session import WorkoutSession


class User(SQLModel, table=True):
    __table_args__ = (
        CheckConstraint("email = lower(trim(email)) AND length(email) > 0", name="ck_user_email"),
        CheckConstraint("NOT is_superadmin OR is_admin", name="ck_superadmin_role"),
        Index("uq_user_username", text("lower(username)"), unique=True),
        Index("uq_single_superadmin", "is_superadmin", unique=True,
              sqlite_where=text("is_superadmin"), postgresql_where=text("is_superadmin")),
    )
    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(unique=True, index=True)
    username: str
    auth_version: int = Field(default=0, sa_column_kwargs={"server_default": "0"})
    reset_digest: str | None = Field(default=None, max_length=64, unique=True, index=True)
    reset_expires: int | None = None
    hashed_password: str
    is_admin: bool = Field(default=False, sa_column_kwargs={"server_default": false()})
    is_superadmin: bool = Field(default=False, sa_column_kwargs={"server_default": false()})

    created_at: datetime.datetime = Field(default_factory=lambda: datetime.datetime.now(datetime.timezone.utc))

    sessions: list["WorkoutSession"] = Relationship(back_populates="user")

class SignupCode(SQLModel, table=True):
    email_key: str = Field(primary_key=True, max_length=64)
    digest: str = Field(max_length=64)
    sent_at: int
    attempts: int = 0


class LoginSession(SQLModel, table=True):
    digest: str = Field(primary_key=True)
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE")
    version: int
    expires: int
