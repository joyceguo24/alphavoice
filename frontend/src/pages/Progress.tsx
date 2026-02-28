import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, Loader2, XCircle, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { useAppStore } from '../store';
import { Card, CardContent, Button } from '../components/ui';
import { realApi } from '../api';

const PIPELINE_STEPS = [
  'News',
  'Analyst signal',
  'Social sentiment',
  'SEC/regulatory context',
  'LLM synthesis -> TickerBriefing',
  'Compile PodcastScript',
  'Render audio episode'
];

export default function Progress() {
  const { config, setCurrentRun } = useAppStore();
  const navigate = useNavigate();

  const [overallProgress, setOverallProgress] = useState(0);
  const [tickerStatus, setTickerStatus] = useState<Record<string, string[]>>({});
  const [isCanceled, setIsCanceled] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [isAutoNavigating, setIsAutoNavigating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCanceledRef = useRef(isCanceled);

  useEffect(() => {
    isCanceledRef.current = isCanceled;
  }, [isCanceled]);

  const handleProgress = useCallback((progress: number, tickerStatuses: Record<string, string[]>) => {
    if (isCanceledRef.current) return;
    setOverallProgress(progress);
    setTickerStatus(tickerStatuses);
  }, []);

  useEffect(() => {
    if (!config.portfolio.length) {
      navigate('/');
      return;
    }

    let isMounted = true;

    const runSimulation = async () => {
      try {
        const result = await realApi.generateRun(config, (progress, statuses) => {
          if (isMounted) {
            handleProgress(progress, statuses);
          }
        });

        if (isMounted && !isCanceledRef.current) {
          setIsComplete(true);
          setOverallProgress(100);
          setCurrentRun(result);
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'An unknown error occurred');
        }
      }
    };

    runSimulation();

    return () => {
      isMounted = false;
    };
  }, [config, navigate, setCurrentRun, handleProgress]);

  useEffect(() => {
    if (!isComplete || isCanceled || error || overallProgress < 100) return;
    setIsAutoNavigating(true);
    const timer = window.setTimeout(() => navigate('/results'), 2000);
    return () => window.clearTimeout(timer);
  }, [isComplete, isCanceled, error, overallProgress, navigate]);

  const handleCancel = () => {
    setIsCanceled(true);
  };

  const handleViewResults = () => {
    navigate('/results');
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] space-y-6">
        <AlertCircle size={48} className="text-red-500" />
        <h2 className="text-2xl font-display font-bold text-[#3F5961]">Generation Failed</h2>
        <p className="text-stone-500">{error}</p>
        <Button onClick={() => navigate('/')}>Return to Configure</Button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={
        isAutoNavigating
          ? { opacity: 0, y: -14, scale: 0.99, filter: 'blur(2px)' }
          : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
      }
      transition={{ duration: isAutoNavigating ? 0.45 : 0.3, ease: 'easeInOut' }}
      className="max-w-3xl mx-auto space-y-10"
    >
      <div className="text-center space-y-4 mb-12">
        <h1 className="text-4xl md:text-5xl font-display font-extrabold text-[#3F5961] tracking-tight">
          {isComplete ? 'Episode Ready' : isCanceled ? 'Run Canceled' : 'Generating Episode'}
        </h1>
        <p className="text-stone-500 text-lg md:text-xl max-w-2xl mx-auto">
          {isComplete
            ? 'Your podcast episode has been synthesized successfully.'
            : isCanceled
              ? 'The generation process was aborted.'
              : 'Our AI agents are analyzing your portfolio and synthesizing the audio.'}
        </p>
      </div>

      <Card className="border-stone-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <CardContent className="p-8 space-y-8">
          <div className="space-y-3">
            <div className="flex justify-between text-sm font-medium text-stone-700">
              <span>Overall Progress</span>
              <span className="font-mono">{Math.round(overallProgress)}%</span>
            </div>
            <div className="h-3 bg-stone-100 rounded-full overflow-hidden">
              <motion.div
                className={`h-full rounded-full ${isCanceled ? 'bg-red-500' : 'bg-[#7EACB5]'}`}
                initial={{ width: 0 }}
                animate={{ width: `${overallProgress}%` }}
                transition={{ ease: "linear", duration: 0.5 }}
              />
            </div>
          </div>

          <div className="space-y-6">
            <h3 className="text-sm font-bold text-stone-400 uppercase tracking-widest">Ticker Status</h3>
            <div className="grid gap-6">
              {config.portfolio.map(row => {
                const completedSteps = tickerStatus[row.ticker] || [];
                const currentStepIdx = completedSteps.length;
                const isTickerComplete = currentStepIdx >= PIPELINE_STEPS.length;

                return (
                  <div key={row.ticker} className="border border-stone-200 rounded-[20px] overflow-hidden bg-white shadow-sm">
                    <div className="bg-stone-50/50 px-5 py-4 border-b border-stone-100 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="font-display font-bold text-[#3F5961] text-lg tracking-tight">{row.ticker}</span>
                        <span className="text-xs font-bold px-2.5 py-1 bg-white rounded-md border border-stone-200/60 text-stone-500 shadow-sm">
                          {row.weight}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        {isCanceled ? (
                          <span className="text-red-500 flex items-center gap-1.5 font-semibold"><XCircle size={18}/> Stopped</span>
                        ) : isTickerComplete ? (
                          <span className="text-emerald-600 flex items-center gap-1.5 font-semibold"><CheckCircle2 size={18}/> Complete</span>
                        ) : (
                          <span className="text-[#3F5961] flex items-center gap-1.5 font-semibold"><Loader2 size={18} className="animate-spin"/> Processing</span>
                        )}
                      </div>
                    </div>

                    <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-6">
                      {PIPELINE_STEPS.map((step, idx) => {
                        const isDone = completedSteps.includes(step);
                        const isCurrent = !isDone && idx === currentStepIdx && !isCanceled && !isComplete;

                        return (
                          <div key={step} className={`flex items-center gap-3 text-sm transition-colors duration-300 ${isDone ? 'text-stone-700' : isCurrent ? 'text-[#3F5961] font-semibold' : 'text-stone-400'}`}>
                            {isDone ? (
                              <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                            ) : isCurrent ? (
                              <Loader2 size={16} className="animate-spin text-[#3F5961] shrink-0" />
                            ) : isCanceled && !isDone ? (
                              <XCircle size={16} className="text-red-300 shrink-0" />
                            ) : (
                              <Circle size={16} className="text-stone-200 shrink-0" />
                            )}
                            <span className="truncate">{step}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-center pt-4">
        {isComplete ? (
          <Button size="lg" onClick={handleViewResults} className="w-full sm:w-auto shadow-lg shadow-[#7EACB5]/20">
            {isAutoNavigating ? 'Opening Results…' : 'View Results'}
          </Button>
        ) : isCanceled ? (
          <Button size="lg" variant="outline" onClick={() => navigate('/')} className="w-full sm:w-auto">
            Configure New Run
          </Button>
        ) : (
          <Button size="lg" variant="danger" onClick={handleCancel} className="w-full sm:w-auto">
            Cancel Run
          </Button>
        )}
      </div>
    </motion.div>
  );
}
