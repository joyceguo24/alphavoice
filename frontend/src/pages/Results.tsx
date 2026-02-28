import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Pause, FastForward, Rewind, FileText, FileAudio, PlusCircle, AlertTriangle, TrendingUp, TrendingDown, Minus, Search, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store';
import { Card, CardHeader, CardTitle, CardContent, Button, Badge } from '../components/ui';
import { TickerBriefing, PodcastSegment, PodcastScript } from '../types';

export default function Results() {
  const { currentRun, setConfig, config } = useAppStore();
  const navigate = useNavigate();

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Upload overrides
  const [customScript, setCustomScript] = useState<PodcastScript | null>(null);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!currentRun) {
      navigate('/');
    }
  }, [currentRun, navigate]);

  if (!currentRun) return null;

  const { briefings, discoveryCandidates, completedAt } = currentRun;
  const script = customScript || currentRun.script;
  const activeAudioUrl = customAudioUrl || currentRun.audioUrl;
  const hasRealAudio = Boolean(activeAudioUrl);
  // Total duration: prefer actual audio metadata, fall back to calculated segment end
  const totalDuration = audioDuration || script.segments[script.segments.length - 1]?.endTimeSec || 100;

  const handlePlayPause = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleSeek = (time: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const handleSpeedChange = () => {
    if (audioRef.current) {
      const newRate = playbackRate === 1 ? 1.25 : playbackRate === 1.25 ? 1.5 : 1;
      audioRef.current.playbackRate = newRate;
      setPlaybackRate(newRate);
    }
  };

  const handleAddCandidate = (ticker: string) => {
    setConfig({
      ...config,
      portfolio: [
        ...config.portfolio,
        { id: Date.now().toString(), ticker, weight: 0, notes: 'Added from Discovery' }
      ]
    });
    toast.success(`${ticker} added to next run configure`);
  };

  const handleDownloadTranscript = () => {
    const header = `${script.title}\nPersona: ${script.persona.replace('_', ' ')}\nGenerated: ${new Date(completedAt).toLocaleDateString()}\n\n${'─'.repeat(60)}\n\n`;
    const blob = new Blob([header + script.fullTranscript], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'alphavoice_transcript.txt';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Transcript downloaded');
  };

  const handleDownloadMp3 = () => {
    if (activeAudioUrl) {
      const a = document.createElement('a');
      a.href = activeAudioUrl;
      a.download = 'alphavoice_episode.mp3';
      a.click();
      toast.success('Download started');
    } else {
      toast('Audio is still rendering — try again in a moment.', { icon: '⏳' });
    }
  };

  const handleScriptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (json.segments && json.fullTranscript) {
          setCustomScript(json);
          toast.success('Custom script loaded successfully');
        } else {
          toast.error('Invalid script format. Missing segments or fullTranscript.');
        }
      } catch (err) {
        toast.error('Failed to parse JSON file');
      }
    };
    reader.readAsText(file);
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    setCustomAudioUrl(url);
    setIsPlaying(false);
    setCurrentTime(0);
    toast.success('Custom audio loaded successfully');
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getSignalBadge = (signal: string) => {
    switch (signal) {
      case 'BUY': return <Badge variant="success" className="gap-1"><TrendingUp size={14}/> BUY</Badge>;
      case 'SELL': return <Badge variant="danger" className="gap-1"><TrendingDown size={14}/> SELL</Badge>;
      case 'HOLD': default: return <Badge variant="warning" className="gap-1"><Minus size={14}/> HOLD</Badge>;
    }
  };

  // When the backend has rendered audio and returned actual per-segment timestamps,
  // use them directly (timeScale = 1). Otherwise scale estimated times to match real duration.
  const calculatedTotalSec = script.segments[script.segments.length - 1]?.endTimeSec || 1;
  const timeScale =
    script.hasActualTimestamps || audioDuration <= 0
      ? 1
      : audioDuration / calculatedTotalSec;
  const scaledStart = (seg: PodcastSegment) => seg.startTimeSec * timeScale;
  const scaledEnd = (seg: PodcastSegment) => seg.endTimeSec * timeScale;

  // Pick the last segment whose scaled start is within TOLERANCE of currentTime.
  // The 150ms window absorbs MP3 frame-boundary snapping (~26ms/frame) so clicking
  // segment N never accidentally highlights N-1.
  const SNAP_TOLERANCE = 0.15;
  const currentSegment = (() => {
    let best = script.segments[0];
    for (const seg of script.segments) {
      if (scaledStart(seg) <= currentTime + SNAP_TOLERANCE) {
        best = seg;
      } else {
        break;
      }
    }
    return best;
  })();

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      className="space-y-10 pb-32"
    >
      {/* Header Summary */}
      <div className="flex flex-col items-center text-center gap-6 mb-12">
        <div>
          <h1 className="text-5xl md:text-6xl font-display font-extrabold text-[#3F5961] tracking-tight mb-2">{script.title}</h1>
          <p className="text-stone-500 text-lg mb-6">
            Generated {new Date(completedAt).toLocaleDateString()} • <span className="capitalize font-medium text-stone-700">{script.persona.replace('_', ' ')}</span> Persona
          </p>

          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={handleDownloadTranscript} className="shadow-lg shadow-[#7EACB5]/20 px-8">
              <FileText size={16} className="mr-2" /> Download Transcript
            </Button>
            <Button onClick={handleDownloadMp3} className="shadow-lg shadow-[#7EACB5]/20 px-8">
              <FileAudio size={16} className="mr-2" /> Download MP3
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-10">
          <section>
            <h2 className="text-2xl font-display font-bold text-[#3F5961] mb-6 flex items-center gap-2">
              <AlertTriangle size={24} className="text-[#3F5961]" />
              Ticker Briefings
            </h2>
            <div className="space-y-6">
              {briefings.map((briefing: TickerBriefing) => (
                <Card key={briefing.ticker} className="flex flex-col hover:shadow-md transition-shadow hover:border-stone-200">
                  <CardHeader className="py-4 sm:py-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <CardTitle className="text-3xl font-display">{briefing.ticker}</CardTitle>
                        <div className="text-sm text-stone-500 mt-0 flex items-center gap-1">
                          Confidence: <span className="font-semibold text-stone-700">{briefing.confidence}%</span>
                        </div>
                      </div>
                      {getSignalBadge(briefing.signal)}
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1 flex flex-col pt-2 sm:pt-2">
                    <p className="text-sm text-stone-600 mb-6 leading-relaxed">
                      {briefing.rationale}
                    </p>
                    <div className="mt-auto space-y-4">
                      {briefing.highlights.length > 0 && (
                        <div>
                          <h4 className="text-[10px] font-bold text-emerald-700 uppercase tracking-widest mb-2">Highlights</h4>
                          <ul className="text-sm text-stone-700 list-disc list-inside space-y-1.5">
                            {briefing.highlights.map((h, i) => <li key={i}>{h}</li>)}
                          </ul>
                        </div>
                      )}
                      {briefing.risks.length > 0 && (
                        <div>
                          <h4 className="text-[10px] font-bold text-red-700 uppercase tracking-widest mb-2">Risks</h4>
                          <ul className="text-sm text-stone-700 list-disc list-inside space-y-1.5">
                            {briefing.risks.map((r, i) => <li key={i}>{r}</li>)}
                          </ul>
                        </div>
                      )}
                      {briefing.sourcesUsed.length > 0 && (
                        <div className="pt-4 border-t border-stone-100 flex gap-2 flex-wrap">
                          {briefing.sourcesUsed.map(s => (
                            <span key={s} className="text-[10px] font-bold px-2.5 py-1 bg-stone-100 text-stone-500 rounded-full uppercase tracking-wider">
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>

          {discoveryCandidates.length > 0 && (
            <section>
              <h2 className="text-2xl font-display font-bold text-[#3F5961] mb-6 flex items-center gap-2">
                <Search size={24} className="text-[#3F5961]" />
                Discovery Candidates
              </h2>
              <div className="space-y-4">
                {discoveryCandidates.map(candidate => (
                  <Card key={candidate.ticker} className="hover:border-[#7EACB5]/40 transition-colors">
                    <CardContent className="p-5 flex items-center justify-between">
                      <div>
                        <h4 className="font-display font-bold text-xl text-[#3F5961]">{candidate.ticker}</h4>
                        <p className="text-sm text-stone-500 mt-1">{candidate.reason}</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => handleAddCandidate(candidate.ticker)} className="hover:bg-[#D7EAED] hover:text-[#3F5961]">
                        <PlusCircle size={18} className="mr-2" />
                        Add
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="text-2xl font-display font-bold text-[#3F5961] mb-6 flex items-center gap-2">
              <Play size={24} className="text-[#3F5961]" />
              Episode Timeline
            </h2>
            <Card>
              <CardContent className="p-8">
                <div className="relative border-l-2 border-stone-100 ml-3 space-y-8">
                  {script.segments.map((segment: PodcastSegment) => {
                    const isCurrent = currentSegment?.id === segment.id;
                    const start = scaledStart(segment);
                    const end = scaledEnd(segment);
                    const duration = Math.round(end - start);

                    return (
                      <div
                        key={segment.id}
                        className="relative pl-8 cursor-pointer group"
                        onClick={() => handleSeek(start)}
                      >
                        <div className={`absolute -left-[9px] top-4 w-4 h-4 rounded-full border-2 bg-white transition-colors ${
                          isCurrent ? 'border-[#7EACB5]' : 'border-stone-300 group-hover:border-[#7EACB5]/60'
                        }`} />
                        <div className={`p-4 rounded-2xl transition-all duration-200 ${
                          isCurrent
                            ? 'bg-[#D7EAED]/70 shadow-sm'
                            : 'border border-transparent hover:bg-stone-50'
                        }`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                            <h4 className={`font-display font-bold text-lg transition-colors ${isCurrent ? 'text-[#3F5961]' : 'text-[#3F5961] group-hover:text-[#3F5961]'}`}>
                              {segment.title}
                            </h4>
                            <span className="text-xs font-mono font-medium text-stone-500 bg-stone-100 px-2.5 py-1 rounded-md shrink-0">
                              {formatTime(start)} – {formatTime(end)} ({duration}s)
                            </span>
                          </div>
                          <p className={`text-sm leading-relaxed ${isCurrent ? 'text-[#3F5961] font-medium' : 'text-stone-500'}`}>
                            {segment.transcript}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </section>
      </div>

      {/* Floating Glassmorphism Audio Player */}
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2, type: "spring", stiffness: 200, damping: 20 }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-4xl z-50"
      >
        <div className="bg-[#FFF4EA]/20 backdrop-blur-[30px] backdrop-saturate-150 border border-white/35 shadow-[0_22px_44px_-12px_rgba(63,89,97,0.22)] rounded-[2rem] px-8 py-5 flex items-center justify-between gap-8">

          <div className="hidden md:block w-1/4 truncate">
            <h4 className="font-display font-bold text-[#3F5961] text-sm truncate">{script.title}</h4>
            {hasRealAudio ? (
              <p className="text-xs text-stone-500 truncate mt-0.5">{currentSegment?.title || 'Ready'}</p>
            ) : (
              <p className="text-xs text-[#3F5961] truncate mt-0.5 flex items-center gap-1">
                <Loader2 size={10} className="animate-spin shrink-0" /> Rendering audio…
              </p>
            )}
          </div>

          <div className="flex-1 flex flex-col items-center max-w-2xl">
            <div className="flex items-center gap-6 mb-3">
              <button className={`transition-colors ${hasRealAudio ? 'text-stone-400 hover:text-stone-600' : 'text-stone-200 cursor-not-allowed'}`} onClick={hasRealAudio ? () => handleSeek(Math.max(0, currentTime - 15)) : undefined} disabled={!hasRealAudio}>
                <Rewind size={20} />
              </button>
              <button
                className={`w-14 h-14 rounded-full bg-[#7EACB5] text-white flex items-center justify-center transition-all shadow-lg shadow-[#7EACB5]/20 ${hasRealAudio ? 'hover:bg-[#6f9ca5] hover:scale-105 active:scale-95' : 'opacity-40 cursor-not-allowed'}`}
                onClick={hasRealAudio ? handlePlayPause : undefined}
                disabled={!hasRealAudio}
              >
                {isPlaying ? <Pause size={24} className="fill-current" /> : <Play size={24} className="fill-current ml-1" />}
              </button>
              <button className={`transition-colors ${hasRealAudio ? 'text-stone-400 hover:text-stone-600' : 'text-stone-200 cursor-not-allowed'}`} onClick={hasRealAudio ? () => handleSeek(currentTime + 15) : undefined} disabled={!hasRealAudio}>
                <FastForward size={20} />
              </button>
            </div>

            <div className="w-full flex items-center gap-4 text-xs font-medium text-stone-500 font-mono">
              <span>{formatTime(currentTime)}</span>
              <div
                className={`flex-1 h-2 bg-stone-200/80 rounded-full overflow-hidden relative group ${hasRealAudio ? 'cursor-pointer' : 'cursor-default'}`}
                onClick={hasRealAudio ? (e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pos = (e.clientX - rect.left) / rect.width;
                  handleSeek(pos * totalDuration);
                } : undefined}
              >
                <div
                  className="absolute top-0 left-0 bottom-0 bg-[#7EACB5] rounded-full group-hover:bg-[#6f9ca5] transition-colors"
                  style={{ width: `${(currentTime / totalDuration) * 100}%` }}
                />
              </div>
              <span>{formatTime(totalDuration)}</span>
            </div>
          </div>

          <div className="hidden md:flex w-1/4 justify-end items-center gap-4">
            <button
              className="text-xs font-bold text-stone-600 bg-stone-100/80 hover:bg-stone-200 px-3 py-1.5 rounded-full transition-colors"
              onClick={handleSpeedChange}
            >
              {playbackRate}x
            </button>
          </div>

          {/* Hidden Audio Element — key forces remount when URL changes */}
          <audio
            key={activeAudioUrl || 'no-audio'}
            ref={audioRef}
            onTimeUpdate={handleTimeUpdate}
            onEnded={() => setIsPlaying(false)}
            onLoadedMetadata={() => {
              if (audioRef.current) setAudioDuration(audioRef.current.duration);
            }}
            src={activeAudioUrl || undefined}
          />
        </div>
      </motion.div>

      {/* Hidden file inputs */}
      <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleScriptUpload} />
      <input ref={audioInputRef} type="file" accept=".mp3,audio/*" className="hidden" onChange={handleAudioUpload} />
    </motion.div>
  );
}
