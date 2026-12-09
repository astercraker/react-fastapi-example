import os

from sqlalchemy import (
    BigInteger,
    Column,
    Date,
    DateTime,
    Index,
    LargeBinary,
    MetaData,
    String,
    Table,
    create_engine,
    func,
)

DATABASE_URL = os.environ.get("DATABASE_URL")
engine = create_engine(DATABASE_URL, pool_pre_ping=True) if DATABASE_URL else None

metadata = MetaData()

# Una fila por página vista. No se guarda la IP: solo el país y un hash que
# cambia cada día (ver visit_salts), suficiente para contar visitantes únicos
# por día sin poder reconstruir quién es quién.
visits = Table(
    "visits",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True),
    Column(
        "visited_at",
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    ),
    Column("country_code", String(2), nullable=True),
    Column("path", String(256), nullable=False),
    Column("visitor_hash", String(64), nullable=False),
    Index("ix_visits_visited_at", "visited_at"),
    Index("ix_visits_visitor_hash_visited_at", "visitor_hash", "visited_at"),
)

# Sal aleatoria del día para el hash de visitantes. Las de días anteriores se
# borran: una vez borrada, los hashes viejos ya no se pueden recalcular.
visit_salts = Table(
    "visit_salts",
    metadata,
    Column("day", Date, primary_key=True),
    Column("salt", LargeBinary, nullable=False),
)


def init_db() -> None:
    if engine is not None:
        metadata.create_all(engine)
