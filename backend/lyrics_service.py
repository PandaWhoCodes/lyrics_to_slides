import asyncio
import os
import time
import urllib.parse
from urllib.parse import urlparse
import httpx
from bs4 import BeautifulSoup, Comment
import audit_service

# xAI Grok configuration
XAI_API_KEY = os.getenv("XAI_API_KEY", "")
XAI_MODEL = os.getenv("XAI_MODEL", "grok-4.3")

# Cloudflare Browser Rendering API (/markdown returns full clean Markdown for any page layout)
CLOUDFLARE_API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN", "")
CLOUDFLARE_ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID", "")
CLOUDFLARE_MARKDOWN_URL = (
    f"https://api.cloudflare.com/client/v4/accounts/"
    f"{CLOUDFLARE_ACCOUNT_ID}/browser-rendering/markdown"
)

# Optional Scrape.do residential proxy fallback (free 1,000 credits/mo)
SCRAPEDO_API_KEY = os.getenv("SCRAPEDO_API_KEY", "")

# Domains that routinely block plain datacenter HTTP GETs — go straight to Cloudflare/residential
PROTECTED_DOMAINS = (
    "azlyrics.com",
    "musixmatch.com",
    "genius.com",
)

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

# Strong block-page phrases (checked in page title or short challenge pages — avoids false positives on footers)
STRONG_BLOCK_PHRASES = (
    "just a moment...",
    "checking your browser",
    "verify you are human",
    "request for access",
    "unusual activity from your",
    "please complete the security check",
    "attention required! | cloudflare",
    "pardon our interruption",
    "access to this page has been denied",
)

# Shared async HTTP client (connection pooling across concurrent song extractions)
_http_client: httpx.AsyncClient | None = None
_cf_semaphore: asyncio.Semaphore | None = None
CLOUDFLARE_MAX_CONCURRENCY = int(os.getenv("CLOUDFLARE_MAX_CONCURRENCY", "2"))

# In-flight deduplication + short-lived URL result cache (prevents preload + finalize double-scraping)
_inflight_extractions: dict[str, asyncio.Task] = {}
_recent_extractions: dict[str, tuple[float, str]] = {}
RECENT_CACHE_TTL_SECONDS = 300.0


def get_http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            follow_redirects=True,
            timeout=httpx.Timeout(60.0, connect=10.0),
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
        )
    return _http_client


def _get_cf_semaphore() -> asyncio.Semaphore:
    global _cf_semaphore
    if _cf_semaphore is None:
        _cf_semaphore = asyncio.Semaphore(CLOUDFLARE_MAX_CONCURRENCY)
    return _cf_semaphore


async def close_http_client() -> None:
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
        _http_client = None


def _is_protected_domain(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return any(host == d or host.endswith("." + d) for d in PROTECTED_DOMAINS)


def is_block_page(text: str, title: str = "") -> bool:
    """
    Detect actual CAPTCHA / WAF challenge pages without false-positiving on
    normal pages that mention 'recaptcha' or 'blocked' in footers or lyrics.
    """
    title_lower = (title or "").lower()
    if any(p in title_lower for p in ("just a moment", "access denied", "attention required", "request for access", "robot check")):
        return True

    sample = (text or "")[:3000].lower()
    if any(p in sample for p in STRONG_BLOCK_PHRASES):
        return True

    # Very short body with explicit captcha/403 wording
    if len((text or "").strip()) < 1500:
        if any(p in sample for p in ("captcha", "access denied", "403 forbidden", "are you a robot")):
            return True

    return False


def extract_lyrics_from_html(html_content: str, url: str) -> tuple[str, str]:
    """
    Extract page title and clean lyrics text from raw HTML.
    Handles AZLyrics's unclassed div, common lyrics selectors, and generic pages.
    Returns (title, text).
    """
    soup = BeautifulSoup(html_content, "html.parser")
    page_title = soup.title.get_text(strip=True) if soup.title else ""

    # AZLyrics-specific: lyrics live in the unclassed <div> containing the usage comment
    if "azlyrics.com" in url.lower():
        for comment in soup.find_all(string=lambda t: isinstance(t, Comment)):
            if "azlyrics.com content" in comment.lower():
                parent = comment.parent
                if parent:
                    text = parent.get_text(separator="\n", strip=True)
                    if len(text) > 100:
                        return page_title, f"Title: {page_title}\n\n{text}"

    # Try common lyrics selectors
    lyrics_selectors = [
        {"data-lyrics-container": "true"},
        {"class": "lyrics"},
        {"class": "Lyrics__Container"},
        {"class": "song-lyrics"},
        {"class": "lyric-body"},
        {"id": "lyrics-root"},
        {"class": "song_body-lyrics"},
        {"class": "lyrics-text"},
    ]

    for selector in lyrics_selectors:
        elements = soup.find_all(attrs=selector)
        if elements:
            lyrics_text = "\n".join(elem.get_text(separator="\n", strip=True) for elem in elements)
            if lyrics_text and len(lyrics_text) > 100:
                return page_title, f"Title: {page_title}\n\n{lyrics_text}"

    # Fallback: strip boilerplate tags and return main text
    for tag in soup(["script", "style", "nav", "header", "footer", "aside", "noscript", "svg"]):
        tag.decompose()

    text = soup.get_text(separator="\n", strip=True)
    return page_title, f"Title: {page_title}\n\n{text}"


async def fetch_direct_http(url: str) -> str:
    """
    Tier 1 (fast path, ~300ms): Direct async HTTP GET + BeautifulSoup.
    Works cleanly on most church/worship lyrics sites without needing a browser.
    """
    client = get_http_client()
    print(f"  ⚡ Fast HTTP fetch: {url}")
    response = await client.get(url, headers=BROWSER_HEADERS, timeout=8.0)
    response.raise_for_status()

    page_title, text = extract_lyrics_from_html(response.text, url)
    if is_block_page(text, page_title):
        raise Exception("Direct HTTP hit a CAPTCHA/block page")
    if len(text.strip()) < 150:
        raise Exception("Direct HTTP returned insufficient content (likely JS-rendered)")

    print(f"  ✅ Fast HTTP returned {len(text)} chars")
    return text


async def _call_cloudflare_markdown(url: str, block_scripts: bool = True) -> tuple[str, str]:
    """Single Cloudflare /markdown call with 429 retry. Returns (markdown_text, browser_ms)."""
    client = get_http_client()
    max_retries = 3
    retry_delay = 2
    response = None

    rejected = ["image", "stylesheet", "font", "media", "script"] if block_scripts else ["image", "stylesheet", "font", "media"]
    payload = {
        "url": url,
        "rejectResourceTypes": rejected,
        "gotoOptions": {
            "waitUntil": "domcontentloaded",
            "timeout": 15000 if block_scripts else 20000,
        },
    }

    for attempt in range(max_retries):
        try:
            async with _get_cf_semaphore():
                response = await client.post(
                    CLOUDFLARE_MARKDOWN_URL,
                    headers={
                        "Authorization": f"Bearer {CLOUDFLARE_API_TOKEN}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                    timeout=35.0,
                )
            if response.status_code == 429:
                retry_after_str = response.headers.get("Retry-After")
                sleep_time = (
                    int(retry_after_str)
                    if retry_after_str and retry_after_str.isdigit()
                    else retry_delay * (attempt + 1)
                )
                print(f"  ⚠️  Cloudflare 429 Too Many Requests. Retrying in {sleep_time}s... (Attempt {attempt + 1}/{max_retries})")
                await asyncio.sleep(sleep_time)
                continue
            response.raise_for_status()
            break
        except httpx.HTTPError as req_err:
            if attempt == max_retries - 1:
                raise req_err
            print(f"  ⚠️ Cloudflare connection/API error: {req_err}. Retrying in {retry_delay}s...")
            await asyncio.sleep(retry_delay)

    if response is None:
        raise Exception("Failed to get response from Cloudflare Browser Rendering API")

    data = response.json()
    if not data.get("success"):
        errors = data.get("errors", [])
        raise Exception(f"Cloudflare API error: {errors}")

    markdown_text = (data.get("result") or "").strip()
    browser_ms = response.headers.get("X-Browser-Ms-Used", "?")
    return markdown_text, browser_ms


async def fetch_with_cloudflare(url: str) -> str:
    """
    Tier 2: Cloudflare Browser Rendering /markdown endpoint.
    - Fast path blocks images, stylesheets, fonts, media AND scripts (~1-2s on Genius/AZLyrics)
    - Automatically falls back to allowing scripts if the page is a JS-only SPA (<250 chars)
    """
    if not CLOUDFLARE_API_TOKEN or not CLOUDFLARE_ACCOUNT_ID:
        raise Exception("Cloudflare Browser Rendering credentials not configured")

    print(f"  ☁️  Cloudflare Browser Rendering (/markdown): {url}")
    markdown_text, browser_ms = await _call_cloudflare_markdown(url, block_scripts=True)

    # If the page is a client-rendered SPA that needed JS, retry allowing scripts
    if len(markdown_text) < 250:
        print(f"  🔄 Fast mode returned only {len(markdown_text)} chars — retrying with JS enabled...")
        markdown_text, browser_ms = await _call_cloudflare_markdown(url, block_scripts=False)

    if not markdown_text or len(markdown_text) < 100:
        raise Exception("Cloudflare returned empty or too-short markdown")

    # Extract frontmatter title if present for accurate block detection
    fm_title = ""
    if markdown_text.startswith("---"):
        for line in markdown_text.splitlines()[:10]:
            if line.lower().startswith("title:"):
                fm_title = line.split(":", 1)[1].strip().strip('"')
                break

    if is_block_page(markdown_text, fm_title):
        raise Exception(
            "This site blocked automated access (CAPTCHA). "
            "Please try a different lyrics source."
        )

    print(f"  ✅ Cloudflare /markdown returned {len(markdown_text)} chars (browser time: {browser_ms}ms)")
    return markdown_text


async def fetch_with_scrapedo(url: str) -> str:
    """
    Tier 3 (optional): Scrape.do residential proxy fallback (free 1,000 credits/mo).
    Activated automatically when SCRAPEDO_API_KEY is configured and Tier 1/2 are blocked.
    """
    if not SCRAPEDO_API_KEY:
        raise Exception("SCRAPEDO_API_KEY not configured")

    client = get_http_client()
    encoded_url = urllib.parse.quote(url, safe="")
    scrapedo_url = f"https://api.scrape.do/?token={SCRAPEDO_API_KEY}&url={encoded_url}&super=true"

    print(f"  🛡️  Scrape.do residential proxy: {url}")
    response = await client.get(scrapedo_url, timeout=30.0)
    response.raise_for_status()

    page_title, text = extract_lyrics_from_html(response.text, url)
    if is_block_page(text, page_title):
        raise Exception("This site blocked automated access (CAPTCHA). Please try a different lyrics source.")
    if len(text.strip()) < 100:
        raise Exception("Scrape.do returned insufficient content")

    print(f"  ✅ Scrape.do returned {len(text)} chars")
    return text


async def fetch_page_text(url: str) -> tuple[str, str, list[dict]]:
    """
    Tiered async page fetcher:
      1. Fast direct HTTP (~300ms) for standard/church sites (skipped for known protected domains)
      2. Cloudflare Browser Rendering /markdown (~2-4s, works on AZLyrics & JS sites)
      3. Optional Scrape.do residential proxy (if SCRAPEDO_API_KEY is set and Cloudflare is blocked)
    Returns: (text, winning_provider, attempts_log)
    """
    last_error: Exception | None = None
    attempts: list[dict] = []

    # Tier 1: Fast direct HTTP for non-protected domains
    if not _is_protected_domain(url):
        t0 = time.monotonic()
        try:
            text = await fetch_direct_http(url)
            attempts.append({"provider": "direct_http", "status": "ok", "duration_ms": int((time.monotonic() - t0) * 1000)})
            return text, "direct_http", attempts
        except Exception as e:
            attempts.append({"provider": "direct_http", "status": "error", "duration_ms": int((time.monotonic() - t0) * 1000), "error": str(e)[:300]})
            print(f"  ⚠️ Fast HTTP skipped/failed ({e}) — falling back to Cloudflare")
            last_error = e

    # Tier 2: Cloudflare Browser Rendering /markdown
    if CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID:
        t0 = time.monotonic()
        try:
            text = await fetch_with_cloudflare(url)
            attempts.append({"provider": "cloudflare_markdown", "status": "ok", "duration_ms": int((time.monotonic() - t0) * 1000)})
            return text, "cloudflare_markdown", attempts
        except Exception as cf_err:
            attempts.append({"provider": "cloudflare_markdown", "status": "error", "duration_ms": int((time.monotonic() - t0) * 1000), "error": str(cf_err)[:300]})
            print(f"  ⚠️ Cloudflare failed: {cf_err}")
            last_error = cf_err

    # Tier 3: Optional Scrape.do residential proxy
    if SCRAPEDO_API_KEY:
        t0 = time.monotonic()
        try:
            text = await fetch_with_scrapedo(url)
            attempts.append({"provider": "scrapedo", "status": "ok", "duration_ms": int((time.monotonic() - t0) * 1000)})
            return text, "scrapedo", attempts
        except Exception as sd_err:
            attempts.append({"provider": "scrapedo", "status": "error", "duration_ms": int((time.monotonic() - t0) * 1000), "error": str(sd_err)[:300]})
            print(f"  ⚠️ Scrape.do failed: {sd_err}")
            last_error = sd_err

    err = (
        last_error
        if last_error and ("CAPTCHA" in str(last_error) or "blocked automated" in str(last_error))
        else Exception("Unable to extract lyrics from this source. Please try selecting a different source.")
    )
    err._scrape_attempts = attempts  # type: ignore[attr-defined]
    raise err


def _peek_title(response_text: str) -> str | None:
    if "---TITLE---" in response_text and "---LYRICS---" in response_text:
        try:
            return response_text.split("---TITLE---", 1)[1].split("---LYRICS---", 1)[0].strip()
        except Exception:
            return None
    return None


async def _extract_lyrics_uncached(url: str) -> str:
    """
    Fetch the webpage asynchronously (tiered HTTP -> Cloudflare /markdown -> optional Scrape.do)
    and extract clean, slide-grouped lyrics using xAI Grok.
    Logs every scrape attempt and outcome to Turso scrape_logs.
    """
    t0 = time.monotonic()
    provider: str | None = None
    attempts: list[dict] = []
    chars_fetched: int | None = None
    try:
        lyrics_text, provider, attempts = await fetch_page_text(url)
        chars_fetched = len(lyrics_text)

        # Truncate if too long (to avoid token limits)
        if len(lyrics_text) > 50000:
            lyrics_text = lyrics_text[:50000]

        # Use xAI Grok asynchronously to extract song title and intelligently group lyrics
        print(f"Extracting title and grouping lyrics with {XAI_MODEL}...")
        client = get_http_client()
        grok_response = await client.post(
            "https://api.x.ai/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {XAI_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "model": XAI_MODEL,
                "reasoning_effort": "none",
                "messages": [
                    {
                        "role": "system",
                        "content": """You are a song lyrics extraction assistant for church worship presentations.

Extract the song title and CLEAN lyrics from the provided webpage text.

LANGUAGE REQUIREMENTS:
- PREFER lyrics in English or English transliteration (romanized Latin script)
- If the page has lyrics in non-Latin scripts (Tamil, Telugu, Hindi, Devanagari, Malayalam, etc.):
  1. FIRST check if English transliteration is also available on the page - use that
  2. If no transliteration exists, YOU MUST TRANSLITERATE the lyrics yourself into romanized form
  3. NEVER return 'NO_ENGLISH_LYRICS_FOUND' if you can transliterate the text
- Examples of acceptable output:
  * Full English lyrics
  * Tamil song: "Unga naamam uyaranum" (NOT "உங்க நாமம் உயரணும்")
  * Hindi song: "Kya de sakta hu shukriya tera" (NOT "क्या दे सकता हूं शुक्रिया तेरा")
- ONLY return 'NO_ENGLISH_LYRICS_FOUND' if you cannot find OR transliterate any lyrics

CRITICAL FORMATTING - MUST FOLLOW EXACTLY:
---TITLE---
Song Title by Artist Name
---LYRICS---
Line 1 of verse 1
Line 2 of verse 1
---SLIDE---
Line 1 of chorus
Line 2 of chorus
---SLIDE---
Line 1 of verse 2
Line 2 of verse 2

METADATA TO REMOVE (NEVER include these):
- Section markers: [Intro:], [Verse 1:], [Verse 2:], [Chorus:], [Bridge:], [Outro:], [Pre-Chorus:], etc.
- Artist annotations: [Chandler Moore:], [Brandon Lake:], (feat. Artist Name), etc.
- Performance instructions: (Repeat), (x2), (x3), (2X), etc.
- Ad-libs and sounds: (yeah), (oh), (uh), (woo), (clap), etc.
- Time stamps: [0:45], (2:30), etc.
- Any text in square brackets [ ] or angle brackets < >
- YouTube metadata like "views", "likes", "subscribe"

WHAT TO KEEP:
- Actual song lyrics that are meant to be sung (in ENGLISH or English transliteration ONLY)
- Meaningful parenthetical content that's part of the lyrics, like: (How great is our God), (I will praise)

RULES:
1. First line MUST be exactly "---TITLE---"
2. Second line is the song title with artist (e.g., "What A Beautiful Name by Hillsong Worship")
   - If artist is unknown, just use the song title WITHOUT adding "by UNKNOWN ARTIST"
   - CLEAN the title: Remove (Live), (Official), (Lyric Video), (Audio), etc. from title
   - Example: "Endless Praise (Live) by Maverick City Music" → "Endless Praise by Maverick City Music"
3. Third line MUST be exactly "---LYRICS---"
4. Group lyrics by natural song structure with "---SLIDE---" between sections
5. Keep verses, choruses, and bridges intact as logical units
6. DO NOT include section labels - the structure should be clear from repetition
7. Clean all metadata but preserve the actual lyrics' meaning
8. If no English/transliteration found, return 'NO_ENGLISH_LYRICS_FOUND'
9. If no clear lyrics found, return 'NO_LYRICS_FOUND'

EXAMPLE of what to remove:
[Verse 1: Brandon Lake]
I'll praise in the valley (yeah)
Praise on the mountain (oh)

Should become:
I'll praise in the valley
Praise on the mountain""",
                    },
                    {
                        "role": "user",
                        "content": f"Extract the song title and intelligently grouped lyrics from this webpage:\n\n{lyrics_text}",
                    },
                ],
                "temperature": 0.1,
            },
            timeout=60.0,
        )

        grok_response.raise_for_status()
        result = grok_response.json()

        response_text = result["choices"][0]["message"]["content"].strip()

        if response_text == "NO_ENGLISH_LYRICS_FOUND":
            raise Exception("This page contains only non-English script. Please select a page with English transliteration.")

        if response_text == "NO_LYRICS_FOUND" or len(response_text) < 50:
            raise Exception("Could not extract meaningful lyrics from this page. The site may not have lyrics or may require authentication.")

        print(f"Successfully extracted {len(response_text)} characters")
        await audit_service.log_scrape(
            url=url,
            provider=provider,
            status="ok",
            title=_peek_title(response_text),
            chars_fetched=chars_fetched,
            lyrics_chars=len(response_text),
            attempts=attempts,
            duration_ms=int((time.monotonic() - t0) * 1000),
        )
        return response_text

    except Exception as e:
        err_attempts = getattr(e, "_scrape_attempts", attempts)
        await audit_service.log_scrape(
            url=url,
            provider=provider or "none",
            status="error",
            chars_fetched=chars_fetched,
            attempts=err_attempts,
            error=str(e),
            duration_ms=int((time.monotonic() - t0) * 1000),
        )
        raise Exception(f"Error extracting lyrics: {str(e)}")


async def extract_lyrics(url: str) -> str:
    """
    Deduplicated lyrics extraction:
    - Returns immediately if this URL was extracted within the last 5 minutes
    - Shares a single in-flight asyncio.Task if preload + finalize request the same URL concurrently
    """
    now = time.monotonic()
    cached = _recent_extractions.get(url)
    if cached and (now - cached[0]) < RECENT_CACHE_TTL_SECONDS:
        print(f"  ⚡ Reusing recent extraction for: {url}")
        return cached[1]

    existing_task = _inflight_extractions.get(url)
    if existing_task and not existing_task.done():
        print(f"  🔗 Joining in-flight extraction for: {url}")
        return await asyncio.shield(existing_task)

    task = asyncio.create_task(_extract_lyrics_uncached(url))
    _inflight_extractions[url] = task
    try:
        result = await asyncio.shield(task)
        _recent_extractions[url] = (time.monotonic(), result)
        return result
    finally:
        if _inflight_extractions.get(url) is task:
            _inflight_extractions.pop(url, None)
