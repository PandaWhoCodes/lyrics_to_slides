"""
Audit & observability logging to Turso (user_entries, search_logs, scrape_logs).
All write helpers are best-effort (never raise or break user requests if logging fails).
"""
import json
import uuid
from typing import Any, Optional
from urllib.parse import urlparse
from db import db


def _extract_domain(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower().removeprefix("www.")
    except Exception:
        return ""


async def log_user_entry(
    songs: list[str],
    action: str = "search",
    auto_hit_count: int = 0,
    candidate_count: int = 0,
    status: str = "ok",
    error: Optional[str] = None,
    duration_ms: Optional[int] = None,
) -> None:
    if not db.enabled:
        return
    try:
        await db.execute(
            """INSERT INTO user_entries
               (id, songs_json, song_count, auto_hit_count, candidate_count,
                action, status, error, duration_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                str(uuid.uuid4()),
                json.dumps(songs),
                len(songs),
                auto_hit_count,
                candidate_count,
                action,
                status,
                error[:1000] if error else None,
                duration_ms,
            ],
        )
    except Exception as e:
        print(f"audit log_user_entry failed: {e}")


async def log_search(
    query: str,
    search_type: str = "curated",
    results: Optional[list[dict[str, Any]]] = None,
    status: str = "ok",
    error: Optional[str] = None,
    duration_ms: Optional[int] = None,
) -> None:
    if not db.enabled:
        return
    try:
        compact_results = [
            {
                "title": r.get("title", ""),
                "link": r.get("link", ""),
                "confidence": r.get("confidence"),
                "source": r.get("source"),
            }
            for r in (results or [])[:15]
        ]
        await db.execute(
            """INSERT INTO search_logs
               (id, query, search_type, result_count, results_json,
                status, error, duration_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                str(uuid.uuid4()),
                query,
                search_type,
                len(results or []),
                json.dumps(compact_results),
                status,
                error[:1000] if error else None,
                duration_ms,
            ],
        )
    except Exception as e:
        print(f"audit log_search failed: {e}")


async def log_scrape(
    url: str,
    provider: Optional[str] = None,
    status: str = "ok",
    title: Optional[str] = None,
    chars_fetched: Optional[int] = None,
    lyrics_chars: Optional[int] = None,
    attempts: Optional[list[dict[str, Any]]] = None,
    error: Optional[str] = None,
    duration_ms: Optional[int] = None,
) -> None:
    if not db.enabled:
        return
    try:
        await db.execute(
            """INSERT INTO scrape_logs
               (id, url, domain, provider, status, title,
                chars_fetched, lyrics_chars, attempts_json, error, duration_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                str(uuid.uuid4()),
                url,
                _extract_domain(url),
                provider,
                status,
                title,
                chars_fetched,
                lyrics_chars,
                json.dumps(attempts or []),
                error[:1000] if error else None,
                duration_ms,
            ],
        )
    except Exception as e:
        print(f"audit log_scrape failed: {e}")


def _decode_json_field(row: dict, key: str, new_key: str) -> dict:
    raw = row.pop(key, None)
    try:
        row[new_key] = json.loads(raw) if raw else []
    except Exception:
        row[new_key] = []
    return row


async def get_recent_logs(limit: int = 50, errors_only: bool = False) -> dict:
    """Return recent user_entries, search_logs, scrape_logs, and per-domain scrape health stats."""
    if not db.enabled:
        return {
            "enabled": False,
            "user_entries": [],
            "search_logs": [],
            "scrape_logs": [],
            "domain_stats": [],
        }

    where = "WHERE status = 'error'" if errors_only else ""

    user_entries = await db.query(
        f"SELECT * FROM user_entries {where} ORDER BY created_at DESC LIMIT ?",
        [limit],
    )
    search_logs = await db.query(
        f"SELECT * FROM search_logs {where} ORDER BY created_at DESC LIMIT ?",
        [limit],
    )
    scrape_logs = await db.query(
        f"SELECT * FROM scrape_logs {where} ORDER BY created_at DESC LIMIT ?",
        [limit],
    )
    domain_stats = await db.query(
        """SELECT domain,
                  COUNT(*) AS total,
                  SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_count,
                  SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error_count,
                  CAST(AVG(duration_ms) AS INTEGER) AS avg_ms
           FROM scrape_logs
           GROUP BY domain
           ORDER BY total DESC
           LIMIT 30"""
    )

    return {
        "enabled": True,
        "user_entries": [_decode_json_field(r, "songs_json", "songs") for r in user_entries],
        "search_logs": [_decode_json_field(r, "results_json", "results") for r in search_logs],
        "scrape_logs": [_decode_json_field(r, "attempts_json", "attempts") for r in scrape_logs],
        "domain_stats": domain_stats,
    }
