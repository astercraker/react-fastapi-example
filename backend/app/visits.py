import hashlib
import re
import secrets
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import Connection, delete, func, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from .db import engine, visit_salts, visits
from .geo import country_for_ip

router = APIRouter()

# Navegadores automatizados que sí ejecutan JavaScript y por eso llegan a
# mandar el POST. Los bots que solo descargan HTML nunca llegan aquí.
BOT_UA = re.compile(
    r"bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|"
    r"curl|wget|python|httpx|go-http|java/|okhttp|axios|node-fetch",
    re.IGNORECASE,
)

# Recargar la misma página dentro de esta ventana no cuenta como otra visita.
DEDUP_WINDOW = timedelta(minutes=30)

_salt_cache: dict[date, bytes] = {}


class VisitIn(BaseModel):
    path: str = Field(min_length=1, max_length=256, pattern=r"^/")


class CountryStat(BaseModel):
    code: str | None
    visits: int
    visitors: int


class CountryStats(BaseModel):
    days: int
    total_visits: int
    total_visitors: int
    countries: list[CountryStat]


def _daily_salt(conn: Connection, today: date) -> bytes:
    salt = _salt_cache.get(today)
    if salt is not None:
        return salt
    conn.execute(
        pg_insert(visit_salts)
        .values(day=today, salt=secrets.token_bytes(32))
        .on_conflict_do_nothing(index_elements=["day"])
    )
    conn.execute(delete(visit_salts).where(visit_salts.c.day < today))
    salt = conn.execute(
        select(visit_salts.c.salt).where(visit_salts.c.day == today)
    ).scalar_one()
    _salt_cache.clear()
    _salt_cache[today] = salt
    return salt


@router.post("/visits", status_code=204)
def record_visit(visit: VisitIn, request: Request) -> Response:
    user_agent = request.headers.get("user-agent", "")
    if engine is None or not user_agent or BOT_UA.search(user_agent):
        return Response(status_code=204)

    ip = request.client.host if request.client else ""
    now = datetime.now(UTC)

    with engine.begin() as conn:
        salt = _daily_salt(conn, now.date())
        visitor_hash = hashlib.sha256(
            salt + ip.encode() + b"\0" + user_agent.encode()
        ).hexdigest()

        recent = conn.execute(
            select(visits.c.id)
            .where(visits.c.visitor_hash == visitor_hash)
            .where(visits.c.path == visit.path)
            .where(visits.c.visited_at >= now - DEDUP_WINDOW)
            .limit(1)
        ).first()
        if recent is None:
            conn.execute(
                insert(visits).values(
                    country_code=country_for_ip(ip),
                    path=visit.path,
                    visitor_hash=visitor_hash,
                )
            )
    return Response(status_code=204)


@router.get("/stats/countries", response_model=CountryStats)
def country_stats(days: int = Query(30, ge=1, le=365)) -> CountryStats:
    if engine is None:
        raise HTTPException(status_code=503, detail="Base de datos no configurada")

    since = datetime.now(UTC) - timedelta(days=days)
    with engine.connect() as conn:
        rows = conn.execute(
            select(
                visits.c.country_code,
                func.count().label("visits"),
                func.count(visits.c.visitor_hash.distinct()).label("visitors"),
            )
            .where(visits.c.visited_at >= since)
            .group_by(visits.c.country_code)
            .order_by(func.count().desc())
        ).all()
        total_visitors = conn.execute(
            select(func.count(visits.c.visitor_hash.distinct())).where(
                visits.c.visited_at >= since
            )
        ).scalar_one()

    return CountryStats(
        days=days,
        total_visits=sum(r.visits for r in rows),
        total_visitors=total_visitors,
        countries=[
            CountryStat(code=r.country_code, visits=r.visits, visitors=r.visitors)
            for r in rows
        ],
    )
