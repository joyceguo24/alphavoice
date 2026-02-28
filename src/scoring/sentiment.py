"""
Retail sentiment via RapidAPI social sentiment (primary) with Tavily fallback.

Primary: Finance Social Sentiment for Twitter and StockTwits (RapidAPI)
  - Endpoint: GET /get-social-timestamps/15m
  - Returns 15-min interval post/like/comment counts over the last 24 hours

Fallback: Tavily web search for Reddit/X text snippets
"""

import os
import requests
from langchain_community.tools import TavilySearchResults

RAPIDAPI_HOST = "finance-social-sentiment-for-twitter-and-stocktwits.p.rapidapi.com"


def fetch_combined_sentiment(ticker: str) -> dict:
    """Fetch social sentiment. Tries RapidAPI first, falls back to Tavily."""
    result = _fetch_rapidapi_sentiment(ticker)
    if result.get("source") == "rapidapi" and _extract_intervals(ticker, result.get("data")):
        return result
    return _fetch_tavily_sentiment(ticker)


def format_sentiment_context(sentiment: dict) -> str:
    """Format sentiment data as a text block for LLM prompts."""
    source = sentiment.get("source", "none")
    ticker = sentiment.get("ticker", "?")
    if source == "rapidapi":
        return _format_rapidapi_context(ticker, sentiment["data"])
    # Tavily fallback
    snippets = sentiment.get("all_snippets", [])
    if not snippets:
        return f"No Reddit/X sentiment data retrieved for {ticker}."
    lines = [f"Reddit/X sentiment for {ticker} ({len(snippets)} signals):"]
    for s in snippets[:6]:
        lines.append(f"  - {s}")
    return "\n".join(lines)


# ── RapidAPI ──────────────────────────────────────────────────────────────

def _fetch_rapidapi_sentiment(ticker: str) -> dict:
    api_key = os.environ.get("RAPIDAPI_KEY", "")
    if not api_key:
        return {
            "ticker": ticker,
            "source": "none",
            "data": [],
            "all_snippets": [],
            "error": "RAPIDAPI_KEY not configured",
        }
    try:
        r = requests.get(
            f"https://{RAPIDAPI_HOST}/get-social-timestamps/15m",
            headers={
                "x-rapidapi-host": RAPIDAPI_HOST,
                "x-rapidapi-key":  api_key,
            },
            params={"social": "twitter", "tickers": ticker, "timestamp": "24h"},
            timeout=5,
        )
        if r.status_code >= 400:
            return {
                "ticker": ticker,
                "source": "none",
                "data": [],
                "all_snippets": [],
                "error": f"RapidAPI HTTP {r.status_code}",
            }
        try:
            data = r.json()
        except ValueError:
            return {
                "ticker": ticker,
                "source": "none",
                "data": [],
                "all_snippets": [],
                "error": "RapidAPI returned non-JSON payload",
            }
        if isinstance(data, dict) and any(k in data for k in ("message", "messages", "error", "info")):
            return {
                "ticker": ticker,
                "source": "none",
                "data": [],
                "all_snippets": [],
                "error": "RapidAPI returned error payload",
            }
        return {"ticker": ticker, "source": "rapidapi", "data": data, "all_snippets": []}
    except Exception as e:
        print(f"[sentiment] RapidAPI failed for {ticker}: {e}")
        return {
            "ticker": ticker,
            "source": "none",
            "data": [],
            "all_snippets": [],
            "error": "RapidAPI request failed",
        }


def _format_rapidapi_context(ticker: str, data) -> str:
    # data may be a list of interval dicts, or a dict keyed by ticker
    intervals = _extract_intervals(ticker, data)
    if not intervals:
        return f"No social sentiment data retrieved for {ticker}."

    def _get(obj, *keys):
        for k in keys:
            if k in obj:
                return obj[k] or 0
        return 0

    total_posts    = sum(_get(i, "posts", "twitterPosts")        for i in intervals)
    total_likes    = sum(_get(i, "likes", "twitterLikes")        for i in intervals)
    total_comments = sum(_get(i, "comments", "twitterComments")  for i in intervals)

    # Trend: last 8 intervals (2h) vs first 8 (2h)
    first8 = intervals[:8]
    last8  = intervals[-8:] if len(intervals) >= 16 else intervals
    early  = sum(_get(i, "posts", "twitterPosts") for i in first8)
    recent = sum(_get(i, "posts", "twitterPosts") for i in last8)
    if recent > early * 1.2:
        trend = "rising"
    elif recent < early * 0.8:
        trend = "falling"
    else:
        trend = "stable"

    return (
        f"Twitter/StockTwits social data for {ticker} (last 24h, 15-min intervals):\n"
        f"  Total posts/mentions: {total_posts:,}\n"
        f"  Total likes:          {total_likes:,}\n"
        f"  Total comments:       {total_comments:,}\n"
        f"  Activity trend:       {trend}"
    )


def _extract_intervals(ticker: str, data) -> list:
    if isinstance(data, list):
        return [item for item in data if isinstance(item, dict)]
    if isinstance(data, dict):
        intervals = data.get(ticker, data.get(ticker.upper(), []))
        if isinstance(intervals, list):
            return [item for item in intervals if isinstance(item, dict)]
    return []


# ── Tavily fallback ───────────────────────────────────────────────────────

def _fetch_tavily_sentiment(ticker: str) -> dict:
    reddit = _tavily_news(f"{ticker} stock reddit.com WallStreetBets OR investing")
    x      = _tavily_news(f"${ticker} stock twitter.com OR x.com investing")
    all_snippets = reddit + x
    return {
        "ticker":         ticker,
        "source":         "tavily",
        "data":           [],
        "all_snippets":   all_snippets,
        "total_mentions": len(all_snippets),
    }


def _tavily_news(query: str, max_results: int = 4) -> list:
    try:
        tool = TavilySearchResults(max_results=max_results, search_depth="basic")
        results = tool.invoke({"query": query})
        if isinstance(results, str):
            return [results[:180]]
        snippets = []
        for item in (results or []):
            if isinstance(item, dict):
                snippets.append(
                    f"{item.get('title', '')} — {item.get('content', '')[:120]}"
                )
            elif isinstance(item, str):
                snippets.append(item[:180])
        return snippets
    except Exception as exc:
        print(f"[sentiment] Tavily search failed: {exc}")
        return []
