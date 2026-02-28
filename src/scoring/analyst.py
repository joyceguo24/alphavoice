"""
Analyst signals via Financial Modeling Prep (FMP) API.

Free tier: https://financialmodelingprep.com (register for a free API key).
Falls back to mock data gracefully when FMP_API_KEY is not set.
"""

import os

FMP_BASE = "https://financialmodelingprep.com/stable"


def fetch_analyst_signals(ticker: str) -> dict:
    """Fetch analyst consensus and price target from FMP stable endpoints.

    Returns a dict with keys: ticker, consensus, price_target_avg,
    analyst_count, source ('fmp' or 'mock').
    """
    api_key = os.environ.get("FMP_API_KEY", "").strip()
    if not api_key:
        return _mock(ticker, reason="FMP_API_KEY not configured")

    try:
        import requests
        ratings_resp = requests.get(
            f"{FMP_BASE}/ratings-snapshot",
            params={"symbol": ticker, "apikey": api_key},
            timeout=8,
        )
        targets_resp = requests.get(
            f"{FMP_BASE}/price-target-consensus",
            params={"symbol": ticker, "apikey": api_key},
            timeout=8,
        )

        ratings_text = ratings_resp.text or ""
        targets_text = targets_resp.text or ""
        if "Premium Query Parameter" in ratings_text or "Premium Query Parameter" in targets_text:
            return _mock(ticker, reason="FMP plan does not include this symbol/endpoint")

        try:
            ratings_data = ratings_resp.json()
            targets_data = targets_resp.json()
        except ValueError:
            return _mock(ticker, reason="FMP returned non-JSON analyst payload")

        # FMP may return a plain-text premium message for unsupported symbols/plans.
        if isinstance(ratings_data, str) or isinstance(targets_data, str):
            if "Premium Query Parameter" in str(ratings_data) or "Premium Query Parameter" in str(targets_data):
                return _mock(ticker, reason="FMP plan does not include this symbol/endpoint")
            return _mock(ticker, reason="FMP returned non-JSON analyst payload")

        rating_row = ratings_data[0] if isinstance(ratings_data, list) and ratings_data else {}
        target_row = targets_data[0] if isinstance(targets_data, list) and targets_data else {}
        if not rating_row and not target_row:
            return _mock(ticker, reason="No analyst data returned from FMP stable endpoints")

        rating = (rating_row.get("rating") or "").upper()
        if rating.startswith(("A", "B")):
            consensus = "Buy"
        elif rating.startswith("C"):
            consensus = "Hold"
        elif rating.startswith(("D", "F")):
            consensus = "Sell"
        else:
            consensus = "Hold"

        return {
            "ticker": ticker,
            "consensus": consensus,
            "rating": rating_row.get("rating", "N/A"),
            "overall_score": rating_row.get("overallScore", 0),
            "price_target_avg": target_row.get("targetConsensus"),
            "price_target_high": target_row.get("targetHigh"),
            "price_target_low": target_row.get("targetLow"),
            "analyst_count": 0,
            "source": "fmp",
        }

    except Exception as exc:
        print(f"[analyst] FMP request failed for {ticker}: {exc}")
        return _mock(ticker, reason="FMP request failed")


def format_analyst_context(signals: dict) -> str:
    """Format analyst signals as a text block for LLM prompts."""
    if signals["source"] == "mock":
        reason = signals.get("reason", "Analyst data unavailable")
        return f"Analyst data unavailable for {signals['ticker']} ({reason})."
    target = signals.get("price_target_avg")
    target_text = f"${target}" if isinstance(target, (int, float)) else "N/A"
    return (
        f"Analyst consensus for {signals['ticker']}: {signals['consensus']} "
        f"(FMP rating: {signals.get('rating', 'N/A')}, "
        f"score: {signals.get('overall_score', 0)}, "
        f"target consensus: {target_text})."
    )


def _mock(ticker: str, reason: str = "Analyst data unavailable") -> dict:
    return {
        "ticker": ticker,
        "consensus": "N/A",
        "strong_buy": 0,
        "buy": 0,
        "hold": 0,
        "sell": 0,
        "strong_sell": 0,
        "analyst_count": 0,
        "source": "mock",
        "reason": reason,
    }
