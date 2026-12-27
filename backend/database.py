"""SQLAlchemy 2.0 database engine and session management for PRAVAH.

Connection priority:
  1. `DATABASE_URL` environment variable (PostgreSQL / Supabase) with
     `postgres://` normalization and `pool_pre_ping=True`.
  2. When running on Vercel (`VERCEL` env var set), uses writable ephemeral
     SQLite at `sqlite:////tmp/pravah.db`.
  3. Locally without `DATABASE_URL`, uses zero-config SQLite at
     `sqlite:///./pravah.db`.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Generator

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

REPO_ROOT = Path(__file__).resolve().parent.parent


class Base(DeclarativeBase):
    """Declarative base for all 6 PRAVAH relational tables."""


def resolve_database_url(database_url: str | None = None) -> str:
    """Resolve DATABASE_URL from argument/env, Vercel /tmp SQLite, or local SQLite."""
    raw = (database_url if database_url is not None else os.getenv("DATABASE_URL", "")).strip()
    if raw:
        # Normalize legacy/Supabase postgres:// URIs for SQLAlchemy 2.0
        if raw.startswith("postgres://"):
            return raw.replace("postgres://", "postgresql+psycopg2://", 1)
        if raw.startswith("postgresql://") and "+psycopg2" not in raw:
            return raw.replace("postgresql://", "postgresql+psycopg2://", 1)
        return raw

    if os.getenv("VERCEL"):
        return "sqlite:////tmp/pravah.db"
    return "sqlite:///./pravah.db"


def create_pravah_engine(database_url: str | None = None) -> Engine:
    """Create a configured SQLAlchemy 2.0 Engine for SQLite or PostgreSQL."""
    url = resolve_database_url(database_url)
    if url.startswith("sqlite"):
        return create_engine(
            url,
            connect_args={"check_same_thread": False},
            future=True,
        )
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        future=True,
    )


engine = create_pravah_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine: Engine | None = None) -> None:
    """Create all 6 normalized tables if they do not exist."""
    import backend.models  # noqa: F401 - register ORM models with Base.metadata

    Base.metadata.create_all(bind=target_engine or engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
