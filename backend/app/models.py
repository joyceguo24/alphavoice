from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Literal, Optional

from pydantic import BaseModel, Field


class Signal(str, Enum):
    BUY = "BUY"
    SELL = "SELL"
    HOLD = "HOLD"


class SourceConfigInput(BaseModel):
    analyst_enabled: bool = True
    reddit_enabled: bool = True
    sec_filings_enabled: bool = True
    discovery_enabled: bool = False
    analyst_weight: float = 0.35
    reddit_weight: float = 0.25
    sec_weight: float = 0.40
    form4_weight: float = 0.60
    tenk_weight: float = 0.40


class RunRequest(BaseModel):
    portfolio: dict[str, float] = Field(
        ...,
        description="Ticker to weight map. Weights are normalized server-side.",
    )
    source_config: SourceConfigInput = Field(default_factory=SourceConfigInput)
    persona: Literal["auditor", "daily_brief", "hype_beast"] = "daily_brief"
    discovery_mode: Literal["value_chain", "institutional"] = "value_chain"


class TickerBriefing(BaseModel):
    ticker: str
    weight: float
    signal: Signal
    signal_rationale: str
    sec_summary: str
    news_summary: str
    analyst_summary: str
    sentiment_summary: str
    overall_sentiment: Literal["Bullish", "Bearish", "Neutral"]
    podcast_segment: str


class PodcastSegment(BaseModel):
    segment_id: int
    segment_type: str
    speaker: str
    text: str
    voice_style: str
    pause_after_sec: float = 0.5


class PodcastScript(BaseModel):
    total_segments: int
    estimated_runtime_sec: int
    segments: list[PodcastSegment]


class RunResult(BaseModel):
    ticker_briefings: list[TickerBriefing]
    discovery_results: list[dict[str, str]]
    podcast_json: PodcastScript
    audio_path: Optional[str] = None
    # Actual audio timestamps recorded during ElevenLabs rendering.
    # Keys are segment_id (int); values are [start_sec, end_sec].
    # Empty until render-audio is called.
    segment_timestamps: dict[int, list[float]] = Field(default_factory=dict)


class RunStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class RunProgress(BaseModel):
    step: str = "queued"
    completed_tickers: int = 0
    total_tickers: int = 0


class RunRecord(BaseModel):
    run_id: str
    status: RunStatus
    created_at: datetime
    updated_at: datetime
    request: RunRequest
    progress: RunProgress = Field(default_factory=RunProgress)
    error: Optional[str] = None
    result: Optional[RunResult] = None


class RunCreatedResponse(BaseModel):
    run_id: str
    status: RunStatus


class RenderAudioResponse(BaseModel):
    run_id: str
    audio_path: str
