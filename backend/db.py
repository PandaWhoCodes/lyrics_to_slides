"""
Turso (libSQL) connection + schema for smart multi-version lyrics library.
Uses the sync `libsql` driver (HTTP, not WSS) and wraps calls in asyncio.to_thread
to keep the FastAPI endpoints async-friendly.
"""
import os
import asyncio
import logging
import libsql

logger = logging.getLogger(__name__)

SCHEMA_SQL = [
    """CREATE TABLE IF NOT EXISTS songs_cache (
        id TEXT PRIMARY KEY,
        name_normalized TEXT NOT NULL,
        title_normalized TEXT NOT NULL DEFAULT '',
        artist_normalized TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        artist TEXT,
        aliases TEXT NOT NULL DEFAULT '[]',
        first_lines TEXT NOT NULL DEFAULT '',
        source_url TEXT,
        lyrics TEXT NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
        use_count INTEGER NOT NULL DEFAULT 1,
        UNIQUE(title_normalized, artist_normalized)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_songs_title ON songs_cache(title_normalized)",
    "CREATE INDEX IF NOT EXISTS idx_songs_name ON songs_cache(name_normalized)",
    "CREATE INDEX IF NOT EXISTS idx_songs_updated ON songs_cache(updated_at DESC)",
    # Audit / observability tables
    """CREATE TABLE IF NOT EXISTS user_entries (
        id TEXT PRIMARY KEY,
        songs_json TEXT NOT NULL,
        song_count INTEGER NOT NULL DEFAULT 0,
        auto_hit_count INTEGER NOT NULL DEFAULT 0,
        candidate_count INTEGER NOT NULL DEFAULT 0,
        action TEXT NOT NULL DEFAULT 'search',
        status TEXT NOT NULL DEFAULT 'ok',
        error TEXT,
        duration_ms INTEGER,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    )""",
    "CREATE INDEX IF NOT EXISTS idx_user_entries_created ON user_entries(created_at DESC)",
    """CREATE TABLE IF NOT EXISTS search_logs (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        search_type TEXT NOT NULL DEFAULT 'curated',
        result_count INTEGER NOT NULL DEFAULT 0,
        results_json TEXT,
        status TEXT NOT NULL DEFAULT 'ok',
        error TEXT,
        duration_ms INTEGER,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    )""",
    "CREATE INDEX IF NOT EXISTS idx_search_logs_created ON search_logs(created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_search_logs_status ON search_logs(status)",
    """CREATE TABLE IF NOT EXISTS scrape_logs (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        domain TEXT NOT NULL,
        provider TEXT,
        status TEXT NOT NULL DEFAULT 'ok',
        title TEXT,
        chars_fetched INTEGER,
        lyrics_chars INTEGER,
        attempts_json TEXT,
        error TEXT,
        duration_ms INTEGER,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    )""",
    "CREATE INDEX IF NOT EXISTS idx_scrape_logs_created ON scrape_logs(created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_scrape_logs_domain ON scrape_logs(domain)",
    "CREATE INDEX IF NOT EXISTS idx_scrape_logs_status ON scrape_logs(status)",
]


class Database:
    def __init__(self):
        self._conn = None

    async def connect(self):
        url = os.getenv("TURSO_DATABASE_URL", "")
        token = os.getenv("TURSO_AUTH_TOKEN", "")
        if not url:
            logger.warning("TURSO_DATABASE_URL not set — cache disabled")
            return
        # libsql driver uses HTTP; convert libsql:// → https://
        if url.startswith("libsql://"):
            url = "https://" + url[len("libsql://"):]
        self._conn = await asyncio.to_thread(
            libsql.connect, url, auth_token=token or None
        )
        logger.info("Connected to Turso DB")

    async def close(self):
        if self._conn:
            try:
                await asyncio.to_thread(self._conn.close)
            except Exception:
                pass
            self._conn = None

    @property
    def enabled(self) -> bool:
        return self._conn is not None

    def _exec_sync(self, sql: str, args):
        assert self._conn is not None, "DB not connected"
        if args:
            cur = self._conn.execute(sql, list(args))
        else:
            cur = self._conn.execute(sql)
        self._conn.commit()
        return cur

    async def execute(self, sql: str, args=None):
        return await asyncio.to_thread(self._exec_sync, sql, args or [])

    def _query_sync(self, sql: str, args):
        assert self._conn is not None, "DB not connected"
        cur = self._conn.execute(sql, list(args)) if args else self._conn.execute(sql)
        cols = [d[0] for d in cur.description] if cur.description else []
        return [dict(zip(cols, row)) for row in cur.fetchall()]

    async def query(self, sql: str, args=None):
        return await asyncio.to_thread(self._query_sync, sql, args or [])

    async def query_one(self, sql: str, args=None):
        rows = await self.query(sql, args)
        return rows[0] if rows else None

    async def init_schema(self):
        if not self._conn:
            return
        for stmt in SCHEMA_SQL:
            await self.execute(stmt)
        logger.info("Songs cache schema initialized")


db = Database()
