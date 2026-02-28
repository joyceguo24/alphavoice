import { RunConfig, RunResult, TickerBriefing, PodcastScript, DiscoveryCandidate, Persona } from './types';
import {
  BackendRunRecord,
  BackendRunResult,
  transformConfigToRunRequest,
  transformBackendResult,
} from './backend-adapter';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

const PIPELINE_STEPS = [
  'News',
  'Analyst signal',
  'Social sentiment',
  'SEC/regulatory context',
  'LLM synthesis -> TickerBriefing',
  'Compile PodcastScript',
  'Render audio episode',
];
const TICKER_RESEARCH_STEPS = PIPELINE_STEPS.slice(0, 5);

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// ─── HTTP helpers ──────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).detail || `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function createRun(config: RunConfig): Promise<string> {
  const payload = transformConfigToRunRequest(config);
  const data = await apiFetch<{ run_id: string; status: string }>('/runs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.run_id;
}

async function pollRun(runId: string): Promise<BackendRunRecord> {
  return apiFetch<BackendRunRecord>(`/runs/${runId}`);
}

async function getResult(runId: string): Promise<BackendRunResult> {
  return apiFetch<BackendRunResult>(`/runs/${runId}/result`);
}

async function renderAudio(runId: string): Promise<string | null> {
  try {
    const data = await apiFetch<{ audio_path: string }>(`/runs/${runId}/render-audio`, {
      method: 'POST',
    });
    return data.audio_path;
  } catch {
    return null;
  }
}

// ─── Progress mapping ──────────────────────────────────────────────────────────

/**
 * Derive overall progress percentage from the backend RunRecord.
 * Ticker research accounts for 80% of the bar; discovery + compile + audio = 20%.
 */
function calcProgress(record: BackendRunRecord): number {
  // Backend "completed" means analysis pipeline ended, but frontend still
  // performs finalization (result fetch + audio render call). Keep < 100 here.
  if (record.status === 'completed') return 97;
  if (record.status === 'failed') return 0;
  const { step, completed_tickers, total_tickers } = record.progress;
  const tickerPct = total_tickers > 0 ? (completed_tickers / total_tickers) * 80 : 5;
  if (step === 'running_discovery') return Math.max(tickerPct, 82);
  if (step === 'compiling_podcast') return 88;
  if (step.startsWith('rendering_audio')) return 93;
  if (step === 'audio_rendered') return 97;
  return Math.max(tickerPct, 5);
}

/**
 * Build the per-ticker step status map expected by Progress.tsx.
 * The backend only tells us when ticker research is done (completed_TICKER).
 * Steps 1-5 are per-ticker; steps 6-7 are global and must be gated by
 * compile/render milestones so UI stays in sync with the progress bar.
 */
function buildTickerStatus(
  record: BackendRunRecord,
  portfolioTickers: string[],
  completedSet: Set<string>
): Record<string, string[]> {
  // Extract ticker name from step like "completed_NVDA"
  const match = record.progress.step.match(/^completed_(.+)$/);
  if (match) {
    completedSet.add(match[1].toUpperCase());
  }

  // If the counter says all are done, mark everyone
  if (
    record.progress.total_tickers > 0 &&
    record.progress.completed_tickers >= record.progress.total_tickers
  ) {
    portfolioTickers.forEach(t => completedSet.add(t));
  }

  const step = record.progress.step;
  const compileDone =
    step.startsWith('rendering_audio') ||
    step === 'audio_rendered' ||
    record.status === 'completed';
  const audioDone = step === 'audio_rendered';

  const status: Record<string, string[]> = {};
  for (const ticker of portfolioTickers) {
    if (!completedSet.has(ticker)) {
      status[ticker] = [];
      continue;
    }

    const steps = [...TICKER_RESEARCH_STEPS];
    if (compileDone) steps.push('Compile PodcastScript');
    if (audioDone) steps.push('Render audio episode');
    status[ticker] = steps;
  }
  return status;
}

// ─── Real API ─────────────────────────────────────────────────────────────────

export const realApi = {
  async generateRun(
    config: RunConfig,
    onProgress?: (progress: number, tickerStatus: Record<string, string[]>) => void
  ): Promise<RunResult> {
    const portfolioTickers = config.portfolio
      .map(r => r.ticker.trim().toUpperCase())
      .filter(Boolean);

    // 1. Start the run
    const runId = await createRun(config);

    // 2. Poll until completed or failed
    const completedSet = new Set<string>();
    while (true) {
      await delay(1500);
      const record = await pollRun(runId);
      const tickerStatus = buildTickerStatus(record, portfolioTickers, completedSet);
      const progress = calcProgress(record);

      if (onProgress) {
        onProgress(progress, tickerStatus);
      }

      if (record.status === 'failed') {
        throw new Error(record.error || 'Run failed on the server.');
      }
      if (record.status === 'completed') {
        break;
      }
    }

    // 3. Fetch the full result
    const backendResult = await getResult(runId);

    // 4. Trigger audio rendering (fire-and-await so the URL is ready)
    const audioPath = await renderAudio(runId);

    // 5. Re-fetch after render so segment_timestamps (actual audio positions) are included
    const finalBackendResult = audioPath ? await getResult(runId) : backendResult;

    // 6. Emit terminal UI state only when the entire frontend flow is done.
    if (onProgress) {
      const finalTickerStatus = Object.fromEntries(
        portfolioTickers.map(ticker => [ticker, [...PIPELINE_STEPS]])
      ) as Record<string, string[]>;
      onProgress(100, finalTickerStatus);
    }

    // 7. Transform to frontend shape
    return transformBackendResult(config, runId, finalBackendResult);
  },
};

// ─── Mock API (kept for reference / offline testing) ─────────────────────────

export const mockApi = {
  async generateRun(config: RunConfig, onProgress?: (progress: number, tickerStatus: Record<string, string[]>) => void): Promise<RunResult> {
    const tickers = config.portfolio.map(p => p.ticker).filter(t => t.trim() !== '');

    const steps = [
      'News',
      'Analyst signal',
      'Social sentiment',
      'SEC/regulatory context',
      'LLM synthesis -> TickerBriefing',
      'Compile PodcastScript',
      'Render audio episode'
    ];

    const tickerStatus: Record<string, string[]> = {};
    tickers.forEach(t => { tickerStatus[t] = []; });

    let totalStepsCompleted = 0;
    const totalSteps = tickers.length * steps.length;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      for (const ticker of tickers) {
        await delay(Math.random() * 600 + 200);
        tickerStatus[ticker].push(step);
        totalStepsCompleted++;
        if (onProgress) {
          onProgress(Math.floor((totalStepsCompleted / totalSteps) * 100), { ...tickerStatus });
        }
      }
    }

    const briefings: TickerBriefing[] = tickers.map(ticker => ({
      ticker,
      signal: Math.random() > 0.6 ? 'BUY' : Math.random() > 0.3 ? 'HOLD' : 'SELL',
      confidence: Math.floor(Math.random() * 40) + 60,
      rationale: `Based on recent earnings reports and market sentiment, ${ticker} shows strong potential for the upcoming quarter. However, macroeconomic factors should be monitored closely.`,
      highlights: ['Strong Q3 revenue growth', 'New product line launching next month', 'Favorable regulatory environment'],
      risks: ['Supply chain disruptions', 'Increased competition in key markets'],
      sourcesUsed: ['News', 'Analyst', 'Social', 'SEC'].filter(() => Math.random() > 0.2)
    }));

    const segments = [
      { id: 'intro', title: 'Introduction', startTimeSec: 0, endTimeSec: 15, transcript: getIntroTranscript(config.persona), tickers: [] },
      ...tickers.map((ticker, idx) => ({
        id: `segment-${ticker}`, title: `${ticker} Analysis`,
        startTimeSec: 15 + (idx * 45), endTimeSec: 15 + ((idx + 1) * 45),
        transcript: getTickerTranscript(ticker, config.persona), tickers: [ticker]
      })),
      { id: 'outro', title: 'Conclusion', startTimeSec: 15 + (tickers.length * 45), endTimeSec: 30 + (tickers.length * 45), transcript: getOutroTranscript(config.persona), tickers: [] }
    ];

    const script: PodcastScript = {
      title: `AlphaVoice Daily: ${tickers.join(', ')}`,
      persona: config.persona,
      segments,
      fullTranscript: segments.map(s => s.transcript).join('\n\n')
    };

    const discoveryCandidates: DiscoveryCandidate[] = config.discovery.enabled ? [
      { ticker: 'NVDA', reason: 'High correlation with your tech holdings.' },
      { ticker: 'AMD', reason: 'Strong momentum in the semiconductor sector.' },
      { ticker: 'TSM', reason: 'Key supplier for your current portfolio.' }
    ].slice(0, config.discovery.maxCandidates) : [];

    return { id: `run-${Date.now()}`, config, briefings, script, discoveryCandidates, completedAt: new Date().toISOString() };
  }
};

function getIntroTranscript(persona: Persona) {
  switch (persona) {
    case 'auditor': return "[Host]: Welcome to the AlphaVoice Portfolio Audit. Today, we will be conducting a rigorous examination of your selected assets, focusing on risk mitigation and fundamental stability.";
    case 'hype_beast': return "[Host]: YOOOO! Welcome back to AlphaVoice! We're about to dive into your bags and see what's mooning today! Let's get this bread!";
    case 'daily_brief': default: return "[Host]: Welcome to your AlphaVoice Daily Brief. Here is a concise overview of your portfolio's performance and key signals for today.";
  }
}

function getTickerTranscript(ticker: string, persona: Persona) {
  switch (persona) {
    case 'auditor': return `[Host]: Turning our attention to ${ticker}. Our analysis indicates a moderate risk profile. The balance sheet remains robust, though recent regulatory filings suggest potential headwinds in Q4. We advise maintaining current positions while monitoring closely.`;
    case 'hype_beast': return `[Host]: Alright, let's talk about ${ticker}! The social sentiment is off the charts right now! Diamond hands on this one, folks. The analysts are sleeping on it, but the momentum is undeniable!`;
    case 'daily_brief': default: return `[Host]: Next up is ${ticker}. The consensus signal is currently a HOLD. Recent news highlights steady growth, balanced by minor supply chain concerns. Overall, a stable outlook for the near term.`;
  }
}

function getOutroTranscript(persona: Persona) {
  switch (persona) {
    case 'auditor': return "[Host]: This concludes today's audit. Remember that past performance is not indicative of future results. Please consult with a certified financial planner before making any adjustments.";
    case 'hype_beast': return "[Host]: That's a wrap for today! Smash that like button, stay diamond, and we'll see you on the moon! Peace!";
    case 'daily_brief': default: return "[Host]: Thank you for listening to your AlphaVoice Daily Brief. Have a productive day in the markets.";
  }
}
