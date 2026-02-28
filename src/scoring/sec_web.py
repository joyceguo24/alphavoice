from langchain_community.tools import TavilySearchResults

FORM4_QUERIES = [
    "{ticker} Form 4 insider trading SEC filing 2024 2025",
    "{ticker} insider stock purchases CEO CFO director SEC",
]
TENK_QUERIES = [
    "{ticker} SEC 10-K annual report risk factors revenue 2024",
    "{ticker} SEC filing earnings guidance operating margins",
]


def _tavily_search(query: str, max_results: int = 3) -> list:
    try:
        tool = TavilySearchResults(max_results=max_results, search_depth="advanced")
        results = tool.invoke({"query": query})
        return [
            f"[{r.get('url', '?')}] {r.get('content', '')[:200]}"
            for r in (results or [])
        ]
    except Exception as e:
        print(f"[sec_web] Tavily failed for '{query}': {e}")
        return []


def fetch_sec_filing_context(ticker: str, source_config) -> str:
    form4_n = round(source_config.form4_weight * 4)
    tenk_n  = 4 - form4_n
    queries = (
        [q.format(ticker=ticker) for q in FORM4_QUERIES[:form4_n]] +
        [q.format(ticker=ticker) for q in TENK_QUERIES[:tenk_n]]
    )
    snippets = []
    for query in queries:
        snippets.extend(_tavily_search(query))
    if not snippets:
        return f"No SEC/regulatory data retrieved for {ticker}."
    return f"SEC & regulatory news for {ticker}:\n\n" + "\n\n".join(snippets[:6])
