import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Play, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { useAppStore } from '../store';
import { Card, CardHeader, CardTitle, CardContent, Button, Input, Label, Switch, Slider } from '../components/ui';
import { PortfolioRow, Persona } from '../types';

export default function Configure() {
  const { config, setConfig } = useAppStore();
  const navigate = useNavigate();
  const [localConfig, setLocalConfig] = useState(config);

  const updateConfig = (updates: Partial<typeof config>) => {
    setLocalConfig(prev => ({ ...prev, ...updates }));
  };

  const handleGenerate = () => {
    setConfig(localConfig);
    navigate('/progress');
  };

  const addRow = () => {
    updateConfig({
      portfolio: [...localConfig.portfolio, { id: Date.now().toString(), ticker: '', weight: 0 }]
    });
  };

  const removeRow = (id: string) => {
    updateConfig({
      portfolio: localConfig.portfolio.filter(r => r.id !== id)
    });
  };

  const updateRow = (id: string, field: keyof PortfolioRow, value: any) => {
    updateConfig({
      portfolio: localConfig.portfolio.map(r => r.id === id ? { ...r, [field]: value } : r)
    });
  };

  const loadExample = () => {
    updateConfig({
      portfolio: [
        { id: '1', ticker: 'AAPL', weight: 40, notes: 'Core holding' },
        { id: '2', ticker: 'MSFT', weight: 30, notes: 'Cloud growth' },
        { id: '3', ticker: 'GOOGL', weight: 30, notes: 'AI play' }
      ]
    });
    toast.success('Example portfolio loaded');
  };

  const totalWeight = localConfig.portfolio.reduce((sum, r) => sum + (Number(r.weight) || 0), 0);
  const isWeightValid = totalWeight === 100;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      className="space-y-10 pb-20"
    >
      <div className="flex flex-col items-center text-center gap-6 mb-12">
        <div>
          <h1 className="text-5xl md:text-6xl font-display font-extrabold text-[#3F5961] tracking-tight mb-4">Configure Run</h1>
          <p className="text-stone-500 text-lg md:text-xl max-w-2xl mx-auto">Set up your portfolio and data sources for the next episode.</p>
        </div>
        <div className="flex gap-3">
          <Button onClick={handleGenerate} className="shadow-lg shadow-[#7EACB5]/20 px-8">
            <Play size={18} className="mr-2" />
            Generate Episode
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          {/* Portfolio Settings */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Portfolio</CardTitle>
              <Button variant="ghost" size="sm" onClick={loadExample}>
                <RefreshCw size={14} className="mr-2" />
                Load Example
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-12 gap-4 text-xs font-semibold uppercase tracking-wider text-stone-400 px-2 pb-2 border-b border-stone-100">
                <div className="col-span-3">Ticker</div>
                <div className="col-span-3">Weight (%)</div>
                <div className="col-span-5">Notes</div>
                <div className="col-span-1"></div>
              </div>

              <div className="space-y-3">
                {localConfig.portfolio.map((row) => (
                  <motion.div
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    key={row.id}
                    className="grid grid-cols-12 gap-4 items-center group"
                  >
                    <div className="col-span-3">
                      <Input
                        placeholder="e.g. AAPL"
                        value={row.ticker}
                        onChange={e => updateRow(row.id, 'ticker', e.target.value.toUpperCase())}
                        className="font-mono uppercase"
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        placeholder="0"
                        value={row.weight || ''}
                        onChange={e => updateRow(row.id, 'weight', Number(e.target.value))}
                        className="font-mono"
                      />
                    </div>
                    <div className="col-span-5">
                      <Input
                        placeholder="Optional notes..."
                        value={row.notes || ''}
                        onChange={e => updateRow(row.id, 'notes', e.target.value)}
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Button variant="ghost" size="sm" onClick={() => removeRow(row.id)} className="text-stone-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Trash2 size={18} />
                      </Button>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-stone-100 mt-6">
                <Button variant="ghost" size="sm" onClick={addRow} className="text-[#3F5961] hover:text-[#3F5961] hover:bg-[#D7EAED]">
                  <Plus size={16} className="mr-2" />
                  Add Ticker
                </Button>
                <div className={`text-sm font-medium px-4 py-2 rounded-xl ${isWeightValid ? 'bg-[#D7EAED] text-[#3F5961]' : 'bg-[#D7EAED]/60 text-[#3F5961]'}`}>
                  Total Weight: <span className="font-mono">{totalWeight}%</span>
                  {!isWeightValid && <span className="ml-2 text-xs opacity-80">(Should be 100%)</span>}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Persona Selector */}
          <Card>
            <CardHeader>
              <CardTitle>Podcast Persona</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { id: 'auditor', title: 'The Auditor', desc: 'Serious, risk-focused, analytical.' },
                  { id: 'daily_brief', title: 'Daily Brief', desc: 'Neutral, concise, professional.' },
                  { id: 'hype_beast', title: 'Hype Beast', desc: 'Energetic, meme-heavy, bullish.' }
                ].map(p => (
                  <div
                    key={p.id}
                    onClick={() => updateConfig({ persona: p.id as Persona })}
                    className={`relative p-5 rounded-[20px] border-2 cursor-pointer transition-all duration-200 hover:-translate-y-1 ${
                      localConfig.persona === p.id
                        ? 'border-[#7EACB5] bg-[#D7EAED]/40 shadow-md shadow-[#7EACB5]/10'
                        : 'border-stone-100 hover:border-[#7EACB5]/40 hover:shadow-sm bg-white'
                    }`}
                  >
                    {localConfig.persona === p.id && (
                      <div className="absolute top-4 right-4 w-2.5 h-2.5 rounded-full bg-[#7EACB5]" />
                    )}
                    <h4 className={`font-display font-bold mb-1.5 ${localConfig.persona === p.id ? 'text-[#3F5961]' : 'text-stone-700'}`}>{p.title}</h4>
                    <p className="text-sm text-stone-500 leading-relaxed">{p.desc}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-8">
          {/* Source Settings */}
          <Card>
            <CardHeader>
              <CardTitle>Data Sources</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>News (Polygon)</Label>
                  <Switch
                    checked={localConfig.sources.newsPolygon}
                    onChange={v => updateConfig({ sources: { ...localConfig.sources, newsPolygon: v } })}
                  />
                </div>
                {localConfig.sources.newsPolygon && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="pl-3 border-l-2 border-stone-100 py-1">
                    <div className="flex justify-between text-xs text-stone-500 mb-2">
                      <span>Weight</span>
                      <span className="font-mono">{localConfig.sources.newsPolygonWeight}%</span>
                    </div>
                    <Slider
                      value={localConfig.sources.newsPolygonWeight}
                      onChange={v => updateConfig({ sources: { ...localConfig.sources, newsPolygonWeight: v } })}
                    />
                  </motion.div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Analyst Signals (FMP)</Label>
                  <Switch
                    checked={localConfig.sources.analystFmp}
                    onChange={v => updateConfig({ sources: { ...localConfig.sources, analystFmp: v } })}
                  />
                </div>
                {localConfig.sources.analystFmp && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="pl-3 border-l-2 border-stone-100 py-1">
                    <div className="flex justify-between text-xs text-stone-500 mb-2">
                      <span>Weight</span>
                      <span className="font-mono">{localConfig.sources.analystFmpWeight}%</span>
                    </div>
                    <Slider
                      value={localConfig.sources.analystFmpWeight}
                      onChange={v => updateConfig({ sources: { ...localConfig.sources, analystFmpWeight: v } })}
                    />
                  </motion.div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Social Sentiment</Label>
                  <Switch
                    checked={localConfig.sources.socialRapidApi}
                    onChange={v => updateConfig({ sources: { ...localConfig.sources, socialRapidApi: v } })}
                  />
                </div>
                {localConfig.sources.socialRapidApi && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="pl-3 border-l-2 border-stone-100 py-1 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-stone-500">Tavily Fallback</span>
                      <Switch
                        checked={localConfig.sources.socialTavilyFallback}
                        onChange={v => updateConfig({ sources: { ...localConfig.sources, socialTavilyFallback: v } })}
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-stone-500 mb-2">
                        <span>Weight</span>
                        <span className="font-mono">{localConfig.sources.socialWeight}%</span>
                      </div>
                      <Slider
                        value={localConfig.sources.socialWeight}
                        onChange={v => updateConfig({ sources: { ...localConfig.sources, socialWeight: v } })}
                      />
                    </div>
                  </motion.div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>SEC Context (Tavily)</Label>
                  <Switch
                    checked={localConfig.sources.secTavily}
                    onChange={v => updateConfig({ sources: { ...localConfig.sources, secTavily: v } })}
                  />
                </div>
                {localConfig.sources.secTavily && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="pl-3 border-l-2 border-stone-100 py-1">
                    <div className="flex justify-between text-xs text-stone-500 mb-2">
                      <span>Weight</span>
                      <span className="font-mono">{localConfig.sources.secWeight}%</span>
                    </div>
                    <Slider
                      value={localConfig.sources.secWeight}
                      onChange={v => updateConfig({ sources: { ...localConfig.sources, secWeight: v } })}
                    />
                  </motion.div>
                )}
              </div>

              <div className="pt-6 border-t border-stone-100">
                <h4 className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-4">Effective Source Weights</h4>
                <div className="space-y-3">
                  {(() => {
                    const { newsPolygon, newsPolygonWeight, analystFmp, analystFmpWeight, socialRapidApi, socialWeight, secTavily, secWeight } = localConfig.sources;
                    const activeSources = [
                      { name: 'News', weight: newsPolygon ? newsPolygonWeight : 0 },
                      { name: 'Analyst', weight: analystFmp ? analystFmpWeight : 0 },
                      { name: 'Social', weight: socialRapidApi ? socialWeight : 0 },
                      { name: 'SEC', weight: secTavily ? secWeight : 0 },
                    ].filter(s => s.weight > 0);

                    const total = activeSources.reduce((sum, s) => sum + s.weight, 0);

                    if (total === 0) return <p className="text-xs text-stone-500 italic">No sources selected.</p>;

                    return activeSources.map(s => {
                      const percentage = Math.round((s.weight / total) * 100);
                      return (
                        <div key={s.name} className="flex items-center gap-3 text-xs">
                          <div className="w-14 text-stone-500 font-medium">{s.name}</div>
                          <div className="flex-1 h-1.5 bg-stone-100 rounded-full overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${percentage}%` }}
                              className="h-full bg-[#7EACB5] rounded-full"
                            />
                          </div>
                          <div className="w-8 text-right font-mono text-stone-700">{percentage}%</div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

            </CardContent>
          </Card>

          {/* Discovery Mode */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Discovery Mode</CardTitle>
              <Switch
                checked={localConfig.discovery.enabled}
                onChange={v => updateConfig({ discovery: { ...localConfig.discovery, enabled: v } })}
              />
            </CardHeader>
            {localConfig.discovery.enabled && (
              <CardContent className="space-y-4 pt-0">
                <p className="text-sm text-stone-500 mb-4">
                  Suggests adjacent tickers based on your portfolio.
                </p>
                <div className="space-y-2">
                  <Label>Max Candidates</Label>
                  <select
                    className="flex h-11 w-full rounded-2xl border border-stone-200 bg-white px-4 py-2 text-sm focus:outline-none focus:ring-4 focus:ring-[#7EACB5]/10 focus:border-[#7EACB5] transition-all"
                    value={localConfig.discovery.maxCandidates}
                    onChange={e => updateConfig({ discovery: { ...localConfig.discovery, maxCandidates: Number(e.target.value) } })}
                  >
                    <option value={3}>3</option>
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                  </select>
                </div>

              </CardContent>
            )}
          </Card>
        </div>
      </div>
    </motion.div>
  );
}
