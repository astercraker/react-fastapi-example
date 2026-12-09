import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from .db import engine, init_db
from .visits import router as visits_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        init_db()
    except SQLAlchemyError:
        logger.exception("No se pudieron crear las tablas al arrancar")
    yield


app = FastAPI(title="react-fastapi-example", root_path="/api", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(visits_router)


@app.get("/")
async def root():
    return {"message": "Test Async Hello from FastAPI"}


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/health/db")
async def health_db():
    if engine is None:
        return {"db": "not_configured"}
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"db": "connected"}
    except SQLAlchemyError as e:
        return {"db": "error", "detail": str(e)}
