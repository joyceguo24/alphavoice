/**
 * backend-adapter.ts
 * Pure data-transformation layer — no network calls.
 * Converts between the frontend's RunConfig/RunResult shapes and the
 * backend's RunRequest/RunResult shapes defined in backend/app/models.py.
 */
import { RunConfig, RunResult, TickerBriefing, PodcastScript, PodcastSegment, DiscoveryCandidate } from './types';

// ─── Backend wire types (mirror backend/app/models.py) ────────────────────────

export interface BackendSourceConfig {
  analyst_enabled: boolean;
  reddit_enabled: boolean;
  sec_filings_enabled: boolean;
  discovery_enabled: boolean;
  analyst_weight: number;
  reddit_weight: number;
  sec_weight: number;
  form4_weight: number;
  tenk_weight: number;
}

export interface BackendRunRequest {
  portfolio: Record<string, number>;
  source_config: BackendSourceConfig;
  persona: 'auditor' | 'daily_brief' | 'hype_beast';
  discovery_mode: 'value_chain' | 'institutional';
}

export interface BackendRunProgress {
  step: string;
  completed_tickers: number;
  total_tickers: number;
}

export interface BackendRunRecord {
  run_id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  created_at: string;
  updated_at: string;
  progress: BackendRunProgress;
  error: string | null;
}

export interface BackendTickerBriefing {
  ticker: string;
  weight: number;
  signal: 'BUY' | 'SELL' | 'HOLD';
  signal_rationale: string;
  sec_summary: string;
  news_summary: string;
  analyst_summary: string;
  sentiment_summary: string;
  overall_sentiment: 'Bullish' | 'Bearish' | 'Neutral';
  podcast_segment: string;
}

export interface BackendPodcastSegment {
  segment_id: number;
  segment_type: string;
  speaker: string;
  text: string;
  voice_style: string;
  pause_after_sec: number;
}

export interface BackendPodcastScript {
  total_segments: number;
  estimated_runtime_sec: number;
  segments: BackendPodcastSegment[];
}

export interface BackendRunResult {
  ticker_briefings: BackendTickerBriefing[];
  discovery_results: Array<{ ticker: string; rationale: string }>;
  podcast_json: BackendPodcastScript;
  audio_path: string | null;
  /** Actual ElevenLabs render timestamps: {segment_id: [start_sec, end_sec]} */
  segment_timestamps?: Record<number, [number, number]>;
}

// ─── Frontend → Backend ────────────────────────────────────────────────────────

export function transformConfigToRunRequest(config: RunConfig): BackendRunRequest {
  // Convert portfolio array (weight 0-100) to dict (weight 0-1).
  // The backend normalises weights server-side, so raw values are fine.
  const portfolio: Record<string, number> = {};
  for (const row of config.portfolio) {
    const ticker = row.ticker.trim().toUpperCase();
    if (ticker) {
      portfolio[ticker] = (Number(row.weight) || 0) / 100;
    }
  }

  const { sources, discovery } = config;

  // Normalise source weights so they sum to 1 before sending to backend.
  const rawAnalyst = sources.analystFmp ? sources.analystFmpWeight : 0;
  const rawReddit = sources.socialRapidApi ? sources.socialWeight : 0;
  const rawSec = sources.secTavily ? sources.secWeight : 0;
  const wTotal = (rawAnalyst + rawReddit + rawSec) || 1;

  const round4 = (n: number) => Math.round(n * 10000) / 10000;

  return {
    portfolio,
    source_config: {
      analyst_enabled: sources.analystFmp,
      reddit_enabled: sources.socialRapidApi,
      sec_filings_enabled: sources.secTavily,
      discovery_enabled: discovery.enabled,
      analyst_weight: round4(rawAnalyst / wTotal),
      reddit_weight: round4(rawReddit / wTotal),
      sec_weight: round4(rawSec / wTotal),
      form4_weight: 0.6,
      tenk_weight: 0.4,
    },
    persona: config.persona,
    discovery_mode: 'value_chain',
  };
}

// ─── Backend → Frontend ────────────────────────────────────────────────────────

function sentimentToConfidence(sentiment: 'Bullish' | 'Bearish' | 'Neutral'): number {
  if (sentiment === 'Bullish') return 80;
  if (sentiment === 'Bearish') return 35;
  return 60;
}

/** Split a paragraph into sentences, return up to `max` non-empty ones. */
function sentences(text: string, max: number): string[] {
  return text
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 10)
    .slice(0, max);
}

function extractHighlights(b: BackendTickerBriefing): string[] {
  const items: string[] = [];
  if (b.analyst_summary && !b.analyst_summary.toLowerCase().startsWith('no analyst')) {
    items.push(b.analyst_summary.replace(/\.$/, ''));
  }
  items.push(...sentences(b.news_summary, 2));
  return items.slice(0, 3);
}

function extractRisks(b: BackendTickerBriefing): string[] {
  const RISK_WORDS = ['risk', 'concern', 'headwind', 'declin', 'threat', 'challeng', 'weak', 'pressur', 'sell', 'loss', 'liabilit'];
  const secs = sentences(b.sec_summary, 5);
  const matched = secs.filter(s => RISK_WORDS.some(w => s.toLowerCase().includes(w)));
  // Fall back to first sentence of sentiment_summary if sec has nothing useful
  if (matched.length === 0) {
    const fallback = sentences(b.sentiment_summary, 1);
    return fallback.slice(0, 2);
  }
  return matched.slice(0, 2);
}

function derivedSourcesUsed(config: RunConfig): string[] {
  const used: string[] = [];
  if (config.sources.newsPolygon) used.push('News');
  if (config.sources.analystFmp) used.push('Analyst');
  if (config.sources.socialRapidApi) used.push('Social');
  if (config.sources.secTavily) used.push('SEC');
  return used;
}

function humanizeSegmentType(segmentType: string): string {
  return segmentType
    .split('_')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function detectTickers(text: string, portfolioTickers: string[]): string[] {
  return portfolioTickers.filter(t => text.toUpperCase().includes(t));
}

export function transformBackendResult(
  config: RunConfig,
  runId: string,
  backend: BackendRunResult
): RunResult {
  const portfolioTickers = config.portfolio
    .map(r => r.ticker.trim().toUpperCase())
    .filter(Boolean);

  const sourcesUsed = derivedSourcesUsed(config);

  // ── Briefings ────────────────────────────────────────────────────────────
  const briefings: TickerBriefing[] = backend.ticker_briefings.map(b => ({
    ticker: b.ticker,
    signal: b.signal,
    confidence: sentimentToConfidence(b.overall_sentiment),
    rationale: b.signal_rationale,
    highlights: extractHighlights(b),
    risks: extractRisks(b),
    sourcesUsed,
  }));

  // ── Discovery candidates ──────────────────────────────────────────────────
  const discoveryCandidates: DiscoveryCandidate[] = (backend.discovery_results || []).map(r => ({
    ticker: r.ticker,
    reason: r.rationale,
  }));

  // ── Podcast script ────────────────────────────────────────────────────────
  const totalSec = backend.podcast_json.estimated_runtime_sec || 180;
  const segs = backend.podcast_json.segments;
  const secPerSeg = totalSec / (segs.length || 1);

  const hasActualTimestamps =
    Boolean(backend.segment_timestamps) &&
    Object.keys(backend.segment_timestamps ?? {}).length > 0;

  const segments: PodcastSegment[] = segs.map((s, idx) => {
    const ts = backend.segment_timestamps?.[s.segment_id];
    return {
      id: `segment-${s.segment_id}`,
      title: humanizeSegmentType(s.segment_type),
      startTimeSec: ts ? ts[0] : Math.round(idx * secPerSeg),
      endTimeSec: ts ? ts[1] : Math.round((idx + 1) * secPerSeg),
      transcript: s.text,
      tickers: detectTickers(s.text, portfolioTickers),
    };
  });

  const podcastScript: PodcastScript = {
    title: `AlphaVoice Daily: ${portfolioTickers.join(', ')}`,
    persona: config.persona,
    segments,
    fullTranscript: segments.map(s => s.transcript).join('\n\n'),
    hasActualTimestamps,
  };

  // ── Audio URL ─────────────────────────────────────────────────────────────
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
  const audioUrl = backend.audio_path
    ? (backend.audio_path.startsWith('http')
        ? backend.audio_path
        : `${apiBase}${backend.audio_path}`)
    : undefined;

  return {
    id: runId,
    config,
    briefings,
    script: podcastScript,
    discoveryCandidates,
    completedAt: new Date().toISOString(),
    audioUrl,
  };
}
