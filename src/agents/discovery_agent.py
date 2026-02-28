"""
Discovery Agent: identifies 1-2 new stocks adjacent to the user's current portfolio.

Two modes:
  - "value_chain"    : LLM finds upstream suppliers / downstream customers
  - "institutional"  : LLM simulates 13F hedge-fund shadowing
"""

import json
import re

from langchain_core.messages import HumanMessage, SystemMessage


# ---------------------------------------------------------------------------
# Prompt templates
# ---------------------------------------------------------------------------

VALUE_CHAIN_PROMPT = """\
You are an expert at value-chain investing.

Given a portfolio of stocks, identify exactly 1-2 adjacent companies that would \
benefit from the same secular trends — focusing on upstream suppliers, downstream \
customers, or critical infrastructure enablers.

Portfolio: {tickers}

Rules:
- Do NOT suggest any ticker already in the portfolio.
- Focus on companies with high revenue exposure to the given portfolio themes.
- Prefer publicly traded US equities.

Return ONLY a valid JSON array (no markdown, no explanation):
[
  {{"ticker": "SMCI", "rationale": "Primary server-rack supplier for NVDA GPU clusters"}},
  {{"ticker": "VST",  "rationale": "Data-center power provider benefiting from AI electricity demand"}}
]"""

INSTITUTIONAL_PROMPT = """\
You are simulating the output of a 13F hedge-fund filing screener.

Given the following stocks, identify 1-2 tickers that top quantitative hedge funds \
(e.g., Two Sigma, Citadel, Renaissance) have been quietly accumulating based on \
publicly available 13F data and general market knowledge.

Portfolio: {tickers}

Rules:
- Do NOT suggest any ticker already in the portfolio.
- Focus on positions that would represent a thematic complement to the portfolio.
- Prefer stocks with growing institutional ownership in the last 2 quarters.

Return ONLY a valid JSON array (no markdown, no explanation):
[
  {{"ticker": "ARM", "rationale": "Citadel added 3M shares in Q4 2024 — AI chip design play"}},
  {{"ticker": "CRWD", "rationale": "Cybersecurity hedge across AI infrastructure themes"}}
]"""


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def run_discovery(tickers: list, llm, mode: str = "value_chain") -> list:
    """Run the discovery agent and return a list of candidate dicts.

    Args:
        tickers: list of ticker strings currently in the portfolio
        llm:     an initialized LangChain chat model
        mode:    "value_chain" or "institutional"

    Returns:
        list of dicts like [{"ticker": "SMCI", "rationale": "..."}]
        Returns [] on failure.
    """
    prompt = VALUE_CHAIN_PROMPT if mode == "value_chain" else INSTITUTIONAL_PROMPT
    tickers_str = ", ".join(tickers)

    try:
        response = llm.invoke([
            SystemMessage(content=prompt.format(tickers=tickers_str)),
            HumanMessage(content="Identify discovery candidates now."),
        ])
        return _parse_json_list(response.content)
    except Exception as exc:
        print(f"[discovery_agent] LLM call failed: {exc}")
        return []


def format_discovery_context(discovery_results: list) -> str:
    """Format discovery results as a text block for the podcast compiler prompt."""
    if not discovery_results:
        return "No discovery candidates identified."
    lines = ["Discovery candidates (not currently in portfolio):"]
    for d in discovery_results:
        lines.append(f"  - {d.get('ticker', '?')}: {d.get('rationale', '')}")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _parse_json_list(text: str) -> list:
    """Extract and parse a JSON array from LLM output."""
    text = text.strip()
    match = re.search(r"\[.*\]", text, re.DOTALL)
    if match:
        try:
            result = json.loads(match.group())
            if isinstance(result, list):
                return result
        except json.JSONDecodeError:
            pass
    return []
