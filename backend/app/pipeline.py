from __future__ import annotations

import json
import operator
import os
import sys
from pathlib import Path
from threading import Lock
from typing import Annotated

import static_ffmpeg
from elevenlabs.client import ElevenLabs
from langchain.chat_models import init_chat_model
from langchain_community.agent_toolkits.polygon.toolkit import PolygonToolkit
from langchain_community.utilities.polygon import PolygonAPIWrapper
from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send
from pydub import AudioSegment as PyDubSegment
from typing_extensions import List, TypedDict

from .models import PodcastScript, RunRequest, RunResult, TickerBriefing
from .store import InMemoryRunStore

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.agents.discovery_agent import format_discovery_context, run_discovery  # noqa: E402
from src.agents.personas import get_persona  # noqa: E402
from src.scoring.analyst import fetch_analyst_signals, format_analyst_context  # noqa: E402
from src.scoring.sec_web import fetch_sec_filing_context  # noqa: E402
from src.scoring.sentiment import fetch_combined_sentiment, format_sentiment_context  # noqa: E402
from src.scoring.weights import SourceConfig  # noqa: E402

DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"
VOICE_MAPPING = {
    "Host A": "21m00Tcm4TlvDq8ikWAM",
    "Host B": "JBFqnCBsd6RMkjVDRZzb",
    "The Auditor": "pNInz6obpgDQGcFmaJgB",
    "The Hype Beast": "EXAVITQu4vr4xnSDxMaL",
}


class AlphaVoiceState(TypedDict):
    portfolio: dict
    source_config: SourceConfig
    persona: str
    discovery_mode: str
    ticker_briefings: Annotated[list, operator.add]
    discovery_results: list
    podcast_json: dict
    audio_path: str


class TickerStateV2(TypedDict):
    ticker: str
    weight: float
    source_config: SourceConfig
    sec_context: str
    news_headlines: List[str]
    analyst_context: str
    sentiment_context: str
    ticker_briefings: list


class TickerOutputStateV2(TypedDict):
    ticker_briefings: list


PROMPT_TICKER_BRIEFING_V2 = """\
You are AlphaVoice, an AI investment analyst preparing a daily podcast briefing.

TICKER: {ticker}
PORTFOLIO WEIGHT: {weight:.1%}

SIGNAL WEIGHTING - prioritize sources according to these weights:
{weight_label}

---
ANALYST SIGNALS ({analyst_pct}% weight):
{analyst_context}

REDDIT / X SENTIMENT ({reddit_pct}% weight):
{sentiment_context}

SEC FILINGS ({sec_pct}% weight - Form 4 insider activity prioritized):
{sec_context}

RECENT NEWS:
{news_headlines}

---
Synthesize all sources into a complete investment briefing.
Weight each source according to its stated percentage.
Be decisive on signal (BUY/SELL/HOLD). Name specific facts.
The podcast_segment should be 60-90 seconds of natural spoken prose - no markdown. Refer to the company by its full name (e.g. "Apple", "Microsoft"), not just the ticker symbol."""

PROMPT_PODCAST_COMPILER_V2 = """\
{persona_prompt}

============================
PORTFOLIO BRIEFINGS:
{briefings_text}

============================
DISCOVERY CANDIDATES:
{discovery_text}
============================

Produce the complete podcast episode now.
Return a valid JSON object matching the PodcastScript schema.
Every segment must have: segment_id, segment_type, speaker, text, voice_style, pause_after_sec."""


def _load_local_secrets_to_env() -> None:
    secrets_path = ROOT / "secrets.json"
    if not secrets_path.exists():
        return
    try:
        with secrets_path.open() as f:
            data = json.load(f)
    except Exception:
        return
    def pick(*keys: str) -> str | None:
        for key in keys:
            value = data.get(key)
            if value:
                return value
        return None

    mappings = [
        (("fmp_api_key", "FMP_API_KEY"), "FMP_API_KEY"),
        (("polygon", "polygon_api_key", "POLYGON_API_KEY"), "POLYGON_API_KEY"),
        (("tavily", "tavily_api_key", "TAVILY_API_KEY"), "TAVILY_API_KEY"),
        (("rapidapi_key", "RAPIDAPI_KEY"), "RAPIDAPI_KEY"),
        (("elevenlabs", "elevenlabs_api_key", "ELEVENLABS_API_KEY"), "ELEVENLABS_API_KEY"),
    ]
    for source_keys, env_key in mappings:
        if os.environ.get(env_key):
            continue
        value = pick(*source_keys)
        if value:
            os.environ[env_key] = value

    if not os.environ.get("OPENAI_API_KEY"):
        openai_value = data.get("openai") or data.get("openai_api_key")
        if openai_value:
            os.environ["OPENAI_API_KEY"] = openai_value


def _init_llm_with_fallback():
    errors: list[str] = []

    openai_key = os.environ.get("OPENAI_API_KEY")
    if openai_key:
        try:
            llm = init_chat_model("gpt-4o-mini", temperature=0, model_provider="openai")
            # Validate credentials early so we can fail over before graph execution.
            llm.invoke("ping")
            return llm, "openai"
        except Exception as exc:  # pragma: no cover - provider/network specific
            errors.append(f"OpenAI failed: {exc}")
    else:
        errors.append("OpenAI failed: OPENAI_API_KEY missing")

    raise RuntimeError("No working LLM provider. " + " | ".join(errors))


def _normalize_portfolio(portfolio: dict[str, float]) -> dict[str, float]:
    cleaned = {ticker.upper(): float(weight) for ticker, weight in portfolio.items() if float(weight) > 0}
    total = sum(cleaned.values()) or 1.0
    return {ticker: round(weight / total, 4) for ticker, weight in cleaned.items()}


def _build_source_config(request: RunRequest) -> SourceConfig:
    cfg = request.source_config
    return SourceConfig(
        analyst_enabled=cfg.analyst_enabled,
        reddit_enabled=cfg.reddit_enabled,
        sec_filings_enabled=cfg.sec_filings_enabled,
        discovery_enabled=cfg.discovery_enabled,
        analyst_weight=cfg.analyst_weight,
        reddit_weight=cfg.reddit_weight,
        sec_weight=cfg.sec_weight,
        form4_weight=cfg.form4_weight,
        tenk_weight=cfg.tenk_weight,
    )


def run_alphavoice_pipeline(run_id: str, request: RunRequest, store: InMemoryRunStore) -> None:
    _load_local_secrets_to_env()

    portfolio = _normalize_portfolio(request.portfolio)
    source_config = _build_source_config(request)
    llm, llm_provider = _init_llm_with_fallback()

    progress_counter = {"done": 0}
    counter_lock = Lock()
    store.mark_running(run_id, total_tickers=len(portfolio))
    store.update_progress(run_id, step=f"building_graph_{llm_provider}")

    polygon = PolygonAPIWrapper()
    polygon_toolkit = PolygonToolkit.from_polygon_api_wrapper(polygon)
    _, _, polygon_news, _ = polygon_toolkit.get_tools()

    def fetch_news_v2(state: TickerStateV2) -> dict:
        ticker = state["ticker"]
        headlines: list[str] = []
        try:
            raw = polygon_news.invoke(ticker)
            articles = json.loads(raw) if isinstance(raw, str) else raw
            for article in (articles or [])[:5]:
                title = article.get("title", "")
                desc = article.get("description", "")[:120]
                headlines.append(f"{title} - {desc}")
        except Exception:
            pass
        return {"news_headlines": headlines or [f"No news retrieved for {ticker}."]}

    def fetch_analyst(state: TickerStateV2) -> dict:
        if not state["source_config"].analyst_enabled:
            return {"analyst_context": "Analyst source disabled by config."}
        signals = fetch_analyst_signals(state["ticker"])
        return {"analyst_context": format_analyst_context(signals)}

    def fetch_sentiment(state: TickerStateV2) -> dict:
        if not state["source_config"].reddit_enabled:
            return {"sentiment_context": "Retail sentiment source disabled by config."}
        sentiment = fetch_combined_sentiment(state["ticker"])
        return {"sentiment_context": format_sentiment_context(sentiment)}

    def retrieve_sec_v2(state: TickerStateV2) -> dict:
        if not state["source_config"].sec_filings_enabled:
            return {"sec_context": "SEC filing source disabled by config."}
        formatted = fetch_sec_filing_context(state["ticker"], state["source_config"])
        return {"sec_context": formatted}

    def write_ticker_briefing_v2(state: TickerStateV2) -> dict:
        ticker = state["ticker"]
        config = state["source_config"]
        weights = config.active_weights()
        news_text = "\n".join(f"- {headline}" for headline in state.get("news_headlines", []))

        system_prompt = PROMPT_TICKER_BRIEFING_V2.format(
            ticker=ticker,
            weight=state["weight"],
            weight_label=config.weight_label(),
            analyst_pct=int(weights.get("analyst", 0) * 100),
            reddit_pct=int(weights.get("reddit", 0) * 100),
            sec_pct=int(weights.get("sec", 0) * 100),
            analyst_context=state.get("analyst_context", "N/A"),
            sentiment_context=state.get("sentiment_context", "N/A"),
            sec_context=state.get("sec_context", "N/A"),
            news_headlines=news_text or "No news retrieved.",
        )

        briefing = llm.with_structured_output(TickerBriefing).invoke(
            [
                SystemMessage(content=system_prompt),
                HumanMessage(content=f"Generate the complete briefing for {ticker}."),
            ]
        )
        briefing.ticker = ticker
        briefing.weight = state["weight"]
        with counter_lock:
            progress_counter["done"] += 1
            done = progress_counter["done"]
        store.update_progress(
            run_id,
            step=f"completed_{ticker}",
            completed_tickers=done,
        )
        return {"ticker_briefings": [briefing]}

    ticker_graph = StateGraph(TickerStateV2, output_schema=TickerOutputStateV2)
    ticker_graph.add_node("fetch_news_v2", fetch_news_v2)
    ticker_graph.add_node("fetch_analyst", fetch_analyst)
    ticker_graph.add_node("fetch_sentiment", fetch_sentiment)
    ticker_graph.add_node("retrieve_sec_v2", retrieve_sec_v2)
    ticker_graph.add_node("write_ticker_briefing_v2", write_ticker_briefing_v2)
    ticker_graph.add_edge(START, "fetch_news_v2")
    ticker_graph.add_edge("fetch_news_v2", "fetch_analyst")
    ticker_graph.add_edge("fetch_analyst", "fetch_sentiment")
    ticker_graph.add_edge("fetch_sentiment", "retrieve_sec_v2")
    ticker_graph.add_edge("retrieve_sec_v2", "write_ticker_briefing_v2")
    ticker_graph.add_edge("write_ticker_briefing_v2", END)
    ticker_subgraph = ticker_graph.compile()

    def initiate_ticker_research_v2(state: AlphaVoiceState):
        store.update_progress(run_id, step="running_ticker_research", completed_tickers=0)
        return [
            Send(
                "ticker_research_v2",
                {
                    "ticker": ticker,
                    "weight": weight,
                    "source_config": state["source_config"],
                },
            )
            for ticker, weight in state["portfolio"].items()
        ]

    def discovery_agent_node(state: AlphaVoiceState) -> dict:
        store.update_progress(
            run_id,
            step="running_discovery",
            completed_tickers=progress_counter["done"],
        )
        if not state["source_config"].discovery_enabled:
            return {"discovery_results": []}
        tickers = list(state["portfolio"].keys())
        results = run_discovery(tickers, llm, mode=state["discovery_mode"])
        return {"discovery_results": results}

    def compile_podcast_json(state: AlphaVoiceState) -> dict:
        store.update_progress(run_id, step="compiling_podcast")
        persona_config = get_persona(state["persona"])
        briefings_parts = []
        for briefing in state["ticker_briefings"]:
            part = (
                f"TICKER: {briefing.ticker} (weight: {briefing.weight:.1%})\n"
                f"SIGNAL: {briefing.signal.value}\n"
                f"RATIONALE: {briefing.signal_rationale}\n"
                f"SENTIMENT: {briefing.overall_sentiment}\n"
                f"ANALYST: {briefing.analyst_summary}\n"
                f"RETAIL SENTIMENT: {briefing.sentiment_summary}\n"
                f"SEC SUMMARY: {briefing.sec_summary}\n"
                f"NEWS SUMMARY: {briefing.news_summary}\n"
                f"PODCAST SEGMENT:\n{briefing.podcast_segment}"
            )
            briefings_parts.append(part)

        system_prompt = PROMPT_PODCAST_COMPILER_V2.format(
            persona_prompt=persona_config["system_prompt"],
            briefings_text="\n\n---\n\n".join(briefings_parts),
            discovery_text=format_discovery_context(state.get("discovery_results", [])),
        )

        script = llm.with_structured_output(PodcastScript).invoke(
            [
                SystemMessage(content=system_prompt),
                HumanMessage(content="Produce the complete podcast script now."),
            ]
        )
        return {"podcast_json": script.model_dump()}

    main_graph = StateGraph(AlphaVoiceState)
    main_graph.add_node("ticker_research_v2", ticker_subgraph)
    main_graph.add_node("discovery_agent", discovery_agent_node)
    main_graph.add_node("compile_podcast_json", compile_podcast_json)
    main_graph.add_conditional_edges(START, initiate_ticker_research_v2, ["ticker_research_v2"])
    main_graph.add_edge("ticker_research_v2", "discovery_agent")
    main_graph.add_edge("discovery_agent", "compile_podcast_json")
    main_graph.add_edge("compile_podcast_json", END)

    alphavoice_graph = main_graph.compile()
    result = alphavoice_graph.invoke(
        {
            "portfolio": portfolio,
            "source_config": source_config,
            "persona": request.persona,
            "discovery_mode": request.discovery_mode,
            "ticker_briefings": [],
            "discovery_results": [],
            "podcast_json": {},
            "audio_path": "",
        }
    )

    run_result = RunResult(
        ticker_briefings=[TickerBriefing.model_validate(b.model_dump()) for b in result["ticker_briefings"]],
        discovery_results=result.get("discovery_results", []),
        podcast_json=PodcastScript.model_validate(result["podcast_json"]),
        audio_path=None,
    )
    store.complete(run_id, result=run_result)

    # Persist result to disk so it survives server restarts.
    result_file = ROOT / "backend" / "outputs" / run_id / "result.json"
    result_file.parent.mkdir(parents=True, exist_ok=True)
    result_file.write_text(run_result.model_dump_json())


def render_audio_for_run(run_id: str, store: InMemoryRunStore) -> str:
    _load_local_secrets_to_env()
    elevenlabs_api_key = os.environ.get("ELEVENLABS_API_KEY")
    if not elevenlabs_api_key:
        raise RuntimeError("ELEVENLABS_API_KEY is required for audio rendering.")

    record = store.get(run_id)
    if not record or not record.result:
        raise RuntimeError("Run result not found.")

    store.update_progress(run_id, step="rendering_audio")

    static_ffmpeg.add_paths()
    elevenlabs_client = ElevenLabs(api_key=elevenlabs_api_key) if elevenlabs_api_key else None
    outputs_dir = ROOT / "backend" / "outputs" / run_id
    segments_dir = outputs_dir / "segments"
    segments_dir.mkdir(parents=True, exist_ok=True)
    output_audio_path = outputs_dir / "alphavoice_episode.mp3"

    combined = PyDubSegment.empty()
    segments = record.result.podcast_json.segments
    total = len(segments)
    provider = "elevenlabs"

    # Track actual start/end times per segment (in milliseconds of combined audio).
    cumulative_ms = 0
    segment_timestamps: dict[int, list[float]] = {}

    for segment in segments:
        segment_path = segments_dir / f"seg_{segment.segment_id:03d}.mp3"
        audio_bytes = _synthesize_with_elevenlabs(
            elevenlabs_client=elevenlabs_client,
            text=segment.text,
            speaker=segment.speaker,
        )

        with segment_path.open("wb") as f:
            f.write(audio_bytes)

        seg_audio = PyDubSegment.from_mp3(segment_path)
        start_ms = cumulative_ms
        combined += seg_audio
        seg_duration_ms = len(seg_audio)
        end_ms = start_ms + seg_duration_ms

        pause_ms = int((segment.pause_after_sec or 0.5) * 1000)
        if pause_ms > 0:
            combined += PyDubSegment.silent(duration=pause_ms)

        cumulative_ms = end_ms + pause_ms
        segment_timestamps[segment.segment_id] = [
            round(start_ms / 1000, 3),
            round(end_ms / 1000, 3),
        ]

        store.update_progress(
            run_id,
            step=f"rendering_audio_{segment.segment_id}_of_{total}_via_{provider}",
        )

    combined.export(output_audio_path, format="mp3")
    media_url = f"/media/{run_id}/alphavoice_episode.mp3"
    store.set_audio_path(run_id, media_url, segment_timestamps)
    return media_url


def _synthesize_with_elevenlabs(elevenlabs_client: ElevenLabs | None, text: str, speaker: str) -> bytes:
    if not elevenlabs_client:
        raise RuntimeError("ElevenLabs client not configured")
    voice_id = VOICE_MAPPING.get(speaker, DEFAULT_VOICE_ID)
    audio_chunks = elevenlabs_client.text_to_speech.convert(
        text=text,
        voice_id=voice_id,
        model_id="eleven_turbo_v2",
        output_format="mp3_44100_128",
    )
    audio_bytes = bytearray()
    for chunk in audio_chunks:
        audio_bytes.extend(chunk)
    if not audio_bytes:
        raise RuntimeError("ElevenLabs returned empty audio")
    return bytes(audio_bytes)
