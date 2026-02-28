export interface PortfolioRow {
  id: string;
  ticker: string;
  weight: number;
  notes?: string;
}

export interface SourceSettings {
  newsPolygon: boolean;
  newsPolygonWeight: number;
  analystFmp: boolean;
  analystFmpMock: boolean;
  analystFmpWeight: number;
  socialRapidApi: boolean;
  socialTavilyFallback: boolean;
  socialWeight: number;
  secTavily: boolean;
  secWeight: number;
}

export type Persona = 'auditor' | 'daily_brief' | 'hype_beast';

export interface DiscoverySettings {
  enabled: boolean;
  maxCandidates: number;
  sectorPreference: string;
}

export interface RunConfig {
  portfolio: PortfolioRow[];
  sources: SourceSettings;
  persona: Persona;
  discovery: DiscoverySettings;
}

export interface TickerBriefing {
  ticker: string;
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  rationale: string;
  highlights: string[];
  risks: string[];
  sourcesUsed: string[];
}

export interface PodcastSegment {
  id: string;
  title: string;
  startTimeSec: number;
  endTimeSec: number;
  transcript: string;
  tickers: string[];
}

export interface PodcastScript {
  title: string;
  persona: Persona;
  segments: PodcastSegment[];
  fullTranscript: string;
  /** True when segment startTimeSec/endTimeSec come from actual ElevenLabs render timestamps,
   *  false/undefined when they are evenly-distributed estimates. */
  hasActualTimestamps?: boolean;
}

export interface DiscoveryCandidate {
  ticker: string;
  reason: string;
}

export interface RunResult {
  id: string;
  config: RunConfig;
  briefings: TickerBriefing[];
  script: PodcastScript;
  discoveryCandidates: DiscoveryCandidate[];
  completedAt: string;
  audioUrl?: string;
}
