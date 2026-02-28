from dataclasses import dataclass, field


@dataclass
class SourceConfig:
    """Controls which data sources are active and their relative weights.

    Weights are auto-normalized by active_weights() — you don't need them to sum to 1.0.
    """

    # --- Toggles ---
    analyst_enabled: bool = True       # Institutional analyst price targets (FMP API or mock)
    reddit_enabled: bool = True        # Reddit / X retail sentiment (DuckDuckGo)
    sec_filings_enabled: bool = True   # SEC RAG via Qdrant
    discovery_enabled: bool = False    # Value-chain / institutional shadowing discovery agent

    # --- Source weights (renormalized automatically) ---
    analyst_weight: float = 0.35
    reddit_weight: float = 0.25
    sec_weight: float = 0.40

    # --- SEC sub-priorities ---
    form4_weight: float = 0.60   # Insider trading (Form 4) vs 10-K risk factors
    tenk_weight: float = 0.40

    def active_weights(self) -> dict:
        """Return weights normalized across only the enabled sources."""
        raw = {}
        if self.analyst_enabled:
            raw["analyst"] = self.analyst_weight
        if self.reddit_enabled:
            raw["reddit"] = self.reddit_weight
        if self.sec_filings_enabled:
            raw["sec"] = self.sec_weight
        total = sum(raw.values()) or 1.0
        return {k: round(v / total, 3) for k, v in raw.items()}

    def sec_queries(self) -> list:
        """Return SEC RAG queries weighted by form4_weight vs tenk_weight.

        With default form4_weight=0.60 → 2 Form 4 queries + 2 10-K queries.
        Set form4_weight=1.0 for Form 4 only; 0.0 for 10-K only.
        """
        FORM4_QUERIES = [
            "insider stock purchases and sales Form 4",
            "director officer share transactions insider trading",
        ]
        TEN_K_QUERIES = [
            "revenue growth trends and guidance",
            "key risk factors and competitive threats",
            "operating expenses and profit margins",
            "management discussion of business outlook",
        ]
        form4_n = round(self.form4_weight * 4)
        tenk_n = 4 - form4_n
        return FORM4_QUERIES[:form4_n] + TEN_K_QUERIES[:tenk_n]

    def weight_label(self) -> str:
        """Human-readable weight summary for LLM prompts."""
        w = self.active_weights()
        parts = []
        if "analyst" in w:
            parts.append(f"Analyst signals ({int(w['analyst']*100)}%)")
        if "reddit" in w:
            parts.append(f"Reddit/X sentiment ({int(w['reddit']*100)}%)")
        if "sec" in w:
            parts.append(f"SEC filings ({int(w['sec']*100)}%)")
        return " | ".join(parts)
