from sqlalchemy import event
from sqlmodel import Session, create_engine
from app.config import settings

connect_args = {"check_same_thread": False} if "sqlite" in settings.database_url else {}
engine = create_engine(
    settings.database_url,
    connect_args=connect_args,
    pool_pre_ping=True,
)

def enable_foreign_keys(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")


if engine.dialect.name == "sqlite":
    event.listen(engine, "connect", enable_foreign_keys)


def get_session():
    with Session(engine) as session:
        yield session
