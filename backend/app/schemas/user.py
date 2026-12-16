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


class SignupEmail(SQLModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize(cls, email):
        return email.lower()


class UserCreate(SignupEmail, PasswordInput):
    pass


class CodeCheck(SignupEmail):
    code: str = Field(pattern=r"^[0-9]{6}$")


class Registration(UserCreate):
    username: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$")
    verification_token: str = Field(min_length=43, max_length=43)


class UserRead(SQLModel):
    username: str
    id: int
    email: str

class AdminUserRead(SQLModel):
    id: int
    username: str
    is_admin: bool
    is_superadmin: bool
    created_at: datetime.datetime
