"""Vercel Python ASGI entrypoint exporting the PRAVAH FastAPI application."""

from __future__ import annotations

from pathlib import Path
import sys

REPO_ROOT = str(Path(__file__).resolve().parent.parent)
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend.main import app  # noqa: E402

__all__ = ["app"]
