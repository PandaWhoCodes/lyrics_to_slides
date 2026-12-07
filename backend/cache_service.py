"""
Smart multi-version song library cache.

Key capabilities:
- Stores multiple versions/artists of the same song cleanly via UNIQUE(title_normalized, artist_normalized)
- Remembers aliases (previous user search queries that resolved to each version)
- Stores first_lines for disambiguation UI and lyric-line lookup
- Multi-signal smart matching:
    1. Exact alias match
    2. Exact title + artist match
    3. Exact/high-confidence title match (auto-hit if unambiguous single version;
       disambiguation candidates if multiple versions exist or a different artist was requested)
    4. Fuzzy title / token / first-line match
"""
import json
import re
import unicodedata
import uuid
from difflib import SequenceMatcher
from typing import Optional
from db import db


def _clean_text(s: str) -> str:
    """Lowercase, strip diacritics, remove parenthetical tags, normalize punctuation & common worship variants."""
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    s = s.lower().strip()
    # Remove (Live), (Official), [Acoustic], etc.
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"\[[^\]]*\]", " ", s)
    # Normalize common worship variants
    s = s.replace("&", " and ")
    s = re.sub(r"\boh\b", "o", s)
    # Keep alphanumeric and spaces only
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_song_query(raw: str) -> tuple[str, str]:
    """
    Parse a song string into (clean_title_display, clean_artist_display).
    Handles:
      - "What A Beautiful Name by Hillsong Worship" -> ("What A Beautiful Name", "Hillsong Worship")
      - "O Come All Ye Faithful - Chris Tomlin"     -> ("O Come All Ye Faithful", "Chris Tomlin")
      - "Amazing Grace | Phil Wickham"              -> ("Amazing Grace", "Phil Wickham")
      - "Amazing Grace"                             -> ("Amazing Grace", "")
    """
    if not raw:
        return "", ""
    text = raw.strip()

    # Check " by " (case-insensitive)
    by_match = re.split(r"\s+by\s+", text, maxsplit=1, flags=re.IGNORECASE)
    if len(by_match) == 2 and by_match[0].strip() and by_match[1].strip():
        artist = by_match[1].strip()
        if artist.lower() in ("unknown", "unknown artist", "various", "various artists"):
            artist = ""
        return by_match[0].strip(), artist

    # Check " - " or " | "
    sep_match = re.split(r"\s+[-|—–]\s+", text, maxsplit=1)
    if len(sep_match) == 2 and sep_match[0].strip() and sep_match[1].strip():
        return sep_match[0].strip(), sep_match[1].strip()

    return text, ""


def normalize_name(name: str) -> str:
    """Backward-compatible helper: normalized title without artist."""
    title, _ = parse_song_query(name)
    return _clean_text(title)


def normalize_artist(artist: str) -> str:
    return _clean_text(artist)


def extract_first_lines(lyrics: str, max_lines: int = 2) -> str:
    """Extract first 2 non-marker lyric lines for version previews and lyric-line search."""
    if not lyrics:
        return ""
    lines = []
    for raw_line in lyrics.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("---"):
            continue
        lines.append(line)
        if len(lines) >= max_lines:
            break
    return " / ".join(lines)


def _parse_aliases(raw_aliases) -> list[str]:
    if not raw_aliases:
        return []
    if isinstance(raw_aliases, list):
        return raw_aliases
    try:
        parsed = json.loads(raw_aliases)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _artist_matches(query_artist_norm: str, row_artist_norm: str) -> bool:
    """True if query artist matches row artist (exact, substring, or token overlap)."""
    if not query_artist_norm or not row_artist_norm:
        return False
    if query_artist_norm == row_artist_norm:
        return True
    if query_artist_norm in row_artist_norm or row_artist_norm in query_artist_norm:
        return True
    q_tokens = set(query_artist_norm.split())
    r_tokens = set(row_artist_norm.split())
    return bool(q_tokens and q_tokens.issubset(r_tokens))


def _score_candidate(raw_query: str, q_title: str, q_artist: str, row: dict) -> tuple[int, str]:
    """
    Score a library row against a parsed user query.
    Returns (score 0..100, match_type).
    match_type values:
      - 'exact'         : exact title + artist match, or exact alias match
      - 'title_only'    : exact title match when user gave no artist
      - 'other_version' : title matches, but user requested a different artist
      - 'fuzzy'         : high-similarity typo/partial title match
      - 'lyric_match'   : user query matches the song's opening lines
      - 'none'          : below threshold
    """
    q_full_norm = _clean_text(raw_query)
    r_title = row.get("title_normalized") or _clean_text(row.get("title", ""))
    r_artist = row.get("artist_normalized") or _clean_text(row.get("artist") or "")
    aliases = _parse_aliases(row.get("aliases"))
    first_lines_norm = _clean_text(row.get("first_lines") or "")

    # 1. Exact alias match (remembered from a previous search -> selection)
    # Only treat as 'exact' if the alias is more specific than the bare title (e.g. includes artist/version hint),
    # otherwise treat as 'title_only' so multi-version disambiguation still works when 2+ singers exist.
    if q_full_norm and q_full_norm in aliases:
        if q_full_norm != r_title:
            return 100, "exact"
        return 95, "title_only"

    # 2. Exact title match
    if q_title and q_title == r_title:
        if q_artist:
            if _artist_matches(q_artist, r_artist):
                return 100, "exact"
            # User asked for a specific artist, but this saved version is a different artist (or unknown)
            return 78, "other_version"
        # No artist specified by user
        return 95, "title_only"

    # 3. Handle case where user typed "Song Title Artist" without "by" or "-"
    # e.g. "o come all ye faithful chris tomlin"
    if q_full_norm and r_title and r_title in q_full_norm:
        remainder = q_full_norm.replace(r_title, "", 1).strip()
        if remainder and r_artist and _artist_matches(remainder, r_artist):
            return 99, "exact"
        if not remainder:
            return 95, "title_only"

    # 4. Fuzzy title match (handles typos like "what a beautful name" or minor wording differences)
    if q_title and r_title:
        ratio = SequenceMatcher(None, q_title, r_title).ratio()
        # Token containment bonus for partial titles (e.g. "come all ye faithful" -> "o come all ye faithful")
        q_tokens = set(q_title.split())
        r_tokens = set(r_title.split())
        token_overlap = (
            len(q_tokens & r_tokens) / max(len(q_tokens), 1)
            if len(q_tokens) >= 2
            else 0.0
        )

        best_sim = max(ratio, token_overlap * 0.92 if token_overlap >= 0.85 else 0.0)
        if best_sim >= 0.80:
            score = int(round(best_sim * 95))
            if q_artist:
                if _artist_matches(q_artist, r_artist):
                    return min(score + 4, 98), "exact" if best_sim >= 0.90 else "fuzzy"
                return min(score - 12, 76), "other_version"
            return score, "fuzzy"

    # 5. First-line / lyric snippet match (user typed a remembered opening line)
    if q_full_norm and len(q_full_norm) >= 10 and first_lines_norm:
        if q_full_norm in first_lines_norm:
            return 82, "lyric_match"
        line_ratio = SequenceMatcher(None, q_full_norm, first_lines_norm).ratio()
        if line_ratio >= 0.72:
            return int(round(line_ratio * 85)), "lyric_match"

    return 0, "none"


async def smart_lookup_batch(song_names: list[str]) -> dict:
    """
    Smart batch lookup against the Turso song library.

    Returns:
      {
        "auto_hits": [
          { ...row_with_lyrics, "song_name": orig, "match_type": ..., "score": ... }
        ],
        "candidates": {
          orig_song_name: [
            { ...row_with_lyrics, "song_name": orig, "match_type": ..., "score": ... }
          ]
        }
      }
    """
    if not db.enabled or not song_names:
        return {"auto_hits": [], "candidates": {}}

    # Fetch lightweight metadata for all cached songs (fast single HTTP query)
    meta_rows = await db.query(
        """SELECT id, name_normalized, title_normalized, artist_normalized,
                  title, artist, aliases, first_lines, source_url, updated_at, use_count
           FROM songs_cache
           ORDER BY use_count DESC, updated_at DESC"""
    )
    if not meta_rows:
        return {"auto_hits": [], "candidates": {}}

    auto_decisions: list[tuple[str, dict, str, int]] = []
    candidate_decisions: dict[str, list[tuple[dict, str, int]]] = {}
    needed_ids: set[str] = set()

    for orig in song_names:
        raw_title, raw_artist = parse_song_query(orig)
        q_title = _clean_text(raw_title)
        q_artist = _clean_text(raw_artist)

        scored: list[tuple[int, int, int, str, dict]] = []
        for row in meta_rows:
            score, match_type = _score_candidate(orig, q_title, q_artist, row)
            if score >= 65:
                scored.append((
                    score,
                    int(row.get("use_count") or 0),
                    int(row.get("updated_at") or 0),
                    match_type,
                    row,
                ))

        if not scored:
            continue

        # Sort by (score desc, use_count desc, updated_at desc)
        scored.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
        top_score, _, _, top_type, top_row = scored[0]

        # Decide: Auto-hit vs Disambiguation candidates
        # 1. Exact alias or exact title+artist match -> auto-hit immediately
        if top_type == "exact" and top_score >= 96:
            auto_decisions.append((orig, top_row, top_type, top_score))
            needed_ids.add(top_row["id"])
            continue

        # 2. User gave NO artist and there is exactly ONE strong title match -> auto-hit!
        #    If there are 2+ saved versions of the same song title -> let user pick on Select screen!
        strong_title_matches = [s for s in scored if s[3] in ("title_only", "fuzzy") and s[0] >= 88]
        if not q_artist and len(strong_title_matches) == 1 and top_score >= 88:
            auto_decisions.append((orig, top_row, top_type, top_score))
            needed_ids.add(top_row["id"])
            continue

        # 3. Otherwise (multiple versions, different artist requested, or fuzzy/lyric match):
        #    Surface top 3 library versions on the Select screen alongside Google results
        top_candidates = scored[:3]
        candidate_decisions[orig] = [(r, mtype, sc) for sc, _, _, mtype, r in top_candidates]
        for _, _, _, _, r in top_candidates:
            needed_ids.add(r["id"])

    if not needed_ids:
        return {"auto_hits": [], "candidates": {}}

    # Fetch full lyrics only for the matched IDs
    id_list = list(needed_ids)
    placeholders = ",".join("?" * len(id_list))
    full_rows = await db.query(
        f"SELECT * FROM songs_cache WHERE id IN ({placeholders})",
        id_list,
    )
    by_id = {r["id"]: r for r in full_rows}

    auto_hits = []
    auto_hit_ids = []
    for orig, meta, mtype, score in auto_decisions:
        full = by_id.get(meta["id"])
        if full:
            auto_hit_ids.append(full["id"])
            auto_hits.append({
                **full,
                "song_name": orig,
                "match_type": mtype,
                "score": score,
            })

    if auto_hit_ids:
        ph = ",".join("?" * len(auto_hit_ids))
        await db.execute(
            f"UPDATE songs_cache SET use_count = use_count + 1 WHERE id IN ({ph})",
            auto_hit_ids,
        )

    candidates: dict[str, list[dict]] = {}
    for orig, items in candidate_decisions.items():
        cand_list = []
        for meta, mtype, score in items:
            full = by_id.get(meta["id"])
            if full:
                cand_list.append({
                    **full,
                    "song_name": orig,
                    "match_type": mtype,
                    "score": score,
                })
        if cand_list:
            candidates[orig] = cand_list

    return {"auto_hits": auto_hits, "candidates": candidates}


async def mark_song_used(song_id: str) -> None:
    if not db.enabled or not song_id:
        return
    await db.execute(
        "UPDATE songs_cache SET use_count = use_count + 1 WHERE id = ?",
        [song_id],
    )


async def upsert_song(
    song_name: str,
    title: str,
    lyrics: str,
    source_url: Optional[str] = None,
    artist: Optional[str] = None,
    song_id: Optional[str] = None,
) -> dict:
    """
    Insert or update a song version in the library.
    - Extracts artist from "Title by Artist" if not explicitly passed
    - Uses UNIQUE(title_normalized, artist_normalized) so multiple singers/versions coexist
    - If song_id is provided (editing an existing cached song), updates that version cleanly
    - Merges normalized song_name into aliases so future identical queries are instant exact hits
    """
    if not db.enabled:
        raise RuntimeError("Cache DB not configured")

    parsed_title, parsed_artist = parse_song_query(title or song_name)
    final_artist = (artist or parsed_artist or "").strip()
    display_title = (
        f"{parsed_title} by {final_artist}"
        if final_artist and " by " not in (title or "").lower()
        else (title or parsed_title).strip()
    )

    title_norm = _clean_text(parsed_title)
    artist_norm = _clean_text(final_artist)
    name_norm = _clean_text(song_name or parsed_title)
    if not title_norm:
        title_norm = name_norm
    if not title_norm:
        raise ValueError("Empty song title")

    first_lines = extract_first_lines(lyrics)
    alias_to_add = _clean_text(song_name) if song_name else ""

    # Check if we're updating an existing row by song_id OR by (title_normalized, artist_normalized)
    existing = None
    if song_id:
        existing = await db.query_one("SELECT * FROM songs_cache WHERE id = ?", [song_id])

    conflict = await db.query_one(
        "SELECT * FROM songs_cache WHERE title_normalized = ? AND artist_normalized = ?",
        [title_norm, artist_norm],
    )

    target = conflict or existing

    if target:
        aliases = _parse_aliases(target.get("aliases"))
        if alias_to_add and alias_to_add not in aliases:
            aliases.append(alias_to_add)
        aliases_json = json.dumps(aliases[:20])

        await db.execute(
            """UPDATE songs_cache
               SET name_normalized = ?,
                   title_normalized = ?,
                   artist_normalized = ?,
                   title = ?,
                   artist = ?,
                   aliases = ?,
                   first_lines = ?,
                   source_url = COALESCE(?, source_url),
                   lyrics = ?,
                   updated_at = unixepoch()
               WHERE id = ?""",
            [
                name_norm,
                title_norm,
                artist_norm,
                display_title,
                final_artist or None,
                aliases_json,
                first_lines,
                source_url,
                lyrics,
                target["id"],
            ],
        )
        final_id = target["id"]
    else:
        final_id = str(uuid.uuid4())
        aliases = [alias_to_add] if alias_to_add else []
        await db.execute(
            """INSERT INTO songs_cache
               (id, name_normalized, title_normalized, artist_normalized,
                title, artist, aliases, first_lines, source_url, lyrics)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            [
                final_id,
                name_norm,
                title_norm,
                artist_norm,
                display_title,
                final_artist or None,
                json.dumps(aliases),
                first_lines,
                source_url,
                lyrics,
            ],
        )

    row = await db.query_one("SELECT * FROM songs_cache WHERE id = ?", [final_id])
    assert row is not None, "row missing after upsert"
    return row


async def search_library(query: str, limit: int = 10) -> list[dict]:
    """Interactive smart search across the saved library."""
    if not db.enabled or not query.strip():
        return []
    res = await smart_lookup_batch([query])
    matches = []
    for hit in res["auto_hits"]:
        matches.append(hit)
    for cand in res["candidates"].get(query, []):
        matches.append(cand)
    return matches[:limit]


async def list_songs(limit: int = 50) -> list[dict]:
    if not db.enabled:
        return []
    return await db.query(
        """SELECT id, title, artist, first_lines, source_url, updated_at, use_count
           FROM songs_cache
           ORDER BY updated_at DESC
           LIMIT ?""",
        [limit],
    )


async def delete_song(song_id: str) -> bool:
    if not db.enabled:
        return False
    await db.execute("DELETE FROM songs_cache WHERE id = ?", [song_id])
    return True
