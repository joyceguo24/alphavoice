import React, { createContext, useContext, useState, useCallback } from 'react';
import { RunConfig, RunResult } from './types';

interface AppState {
  config: RunConfig;
  setConfig: (config: RunConfig) => void;
  currentRun: RunResult | null;
  setCurrentRun: (run: RunResult | null) => void;
  runId: string | null;
}

const defaultConfig: RunConfig = {
  portfolio: [
    { id: '1', ticker: 'AAPL', weight: 40, notes: 'Core holding' },
    { id: '2', ticker: 'MSFT', weight: 30, notes: 'Cloud growth' },
    { id: '3', ticker: 'GOOGL', weight: 30, notes: 'AI play' }
  ],
  sources: {
    newsPolygon: true,
    newsPolygonWeight: 80,
    analystFmp: true,
    analystFmpMock: true,
    analystFmpWeight: 60,
    socialRapidApi: true,
    socialTavilyFallback: false,
    socialWeight: 40,
    secTavily: true,
    secWeight: 50,
  },
  persona: 'daily_brief',
  discovery: {
    enabled: false,
    maxCandidates: 3,
    sectorPreference: '',
  }
};

const AppContext = createContext<AppState | undefined>(undefined);

function safeLocalStorageParse<T>(key: string, validate: (v: unknown) => v is T): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!validate(parsed)) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function isRunResult(v: unknown): v is RunResult {
  return (
    typeof v === 'object' && v !== null &&
    'id' in v && typeof (v as RunResult).id === 'string' &&
    'briefings' in v && Array.isArray((v as RunResult).briefings) &&
    'script' in v
  );
}

function isRunConfig(v: unknown): v is RunConfig {
  return (
    typeof v === 'object' && v !== null &&
    'portfolio' in v && Array.isArray((v as RunConfig).portfolio) &&
    'sources' in v && 'persona' in v
  );
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfigState] = useState<RunConfig>(() =>
    safeLocalStorageParse('alphavoice_config', isRunConfig) ?? defaultConfig
  );

  const [currentRun, setCurrentRunState] = useState<RunResult | null>(() =>
    safeLocalStorageParse('alphavoice_last_run', isRunResult)
  );

  const [runId, setRunId] = useState<string | null>(() =>
    localStorage.getItem('alphavoice_run_id')
  );

  const setConfig = useCallback((newConfig: RunConfig) => {
    setConfigState(newConfig);
    localStorage.setItem('alphavoice_config', JSON.stringify(newConfig));
  }, []);

  const setCurrentRun = useCallback((run: RunResult | null) => {
    setCurrentRunState(run);
    if (run) {
      localStorage.setItem('alphavoice_last_run', JSON.stringify(run));
      localStorage.setItem('alphavoice_run_id', run.id);
      setRunId(run.id);
    } else {
      localStorage.removeItem('alphavoice_last_run');
      localStorage.removeItem('alphavoice_run_id');
      setRunId(null);
    }
  }, []);

  return (
    <AppContext.Provider value={{ config, setConfig, currentRun, setCurrentRun, runId }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppStore() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useAppStore must be used within AppProvider');
  return context;
}
