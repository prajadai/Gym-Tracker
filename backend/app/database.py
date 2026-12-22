from contextvars import ContextVar
from time import perf_counter
from sqlalchemy import event
from sqlmodel import Session, create_engine
from app.config import settings

connect_args = {"check_same_thread": False} if "sqlite" in settings.database_url else {"connect_timeout": 5} if settings.database_url.startswith("postgres") else {}
engine = create_engine(
    settings.database_url,
    connect_args=connect_args,
    pool_pre_ping=True,
    **({"pool_size": 3, "max_overflow": 2, "pool_timeout": 5} if settings.database_url.startswith("postgres") else {}),
)

query_times = ContextVar("query_times", default=None)

@event.listens_for(engine, "before_cursor_execute")
def start_query(conn, cursor, statement, parameters, context, executemany):
    context.nextrep_started = perf_counter()

@event.listens_for(engine, "after_cursor_execute")
def finish_query(conn, cursor, statement, parameters, context, executemany):
    times = query_times.get()
    if times is not None:
        times.append(perf_counter() - context.nextrep_started)


def enable_foreign_keys(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")


if engine.dialect.name == "sqlite":
    event.listen(engine, "connect", enable_foreign_keys)


def get_session():
    with Session(engine) as session:
        yield session
