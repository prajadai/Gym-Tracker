from sqlmodel import SQLModel
from pydantic import EmailStr, Field, field_validator
import datetime

class PasswordInput(SQLModel):
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def check_bytes(cls, password):
        if len(password.encode()) > 72:
            raise ValueError("Password exceeds 72 bytes")
        return password


class UserCreate(PasswordInput):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize(cls, email):
        return email.lower()


class ResetPassword(PasswordInput):
    token: str = Field(min_length=43, max_length=43)


class RecoveryRequest(SQLModel):
    email: EmailStr


class UserRead(SQLModel):
    id: int
    email: str

class AdminUserRead(SQLModel):
    id: int
    email: str
    is_admin: bool
    is_superadmin: bool
    created_at: datetime.datetime