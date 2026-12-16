from sqlalchemy import func
from sqlmodel import Session, select
from app.models.user import User
from app.schemas.user import UserCreate
from app.auth.security import hash_password


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.exec(select(User).where(User.email == email)).first()


def username_taken(db: Session, username: str) -> bool:
    return db.exec(select(User.id).where(func.lower(User.username) == username.lower())).first() is not None


def default_username(db: Session, email: str) -> str:
    base = email.partition("@")[0].lower()
    name = base
    suffix = 2
    while username_taken(db, name):
        name = f"{base}_{suffix}"
        suffix += 1
    return name


def create_user(db: Session, user_in: UserCreate, *, username: str, admin=False) -> User:
    user = User(is_admin=admin, email=user_in.email, username=username,
                hashed_password=hash_password(user_in.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
