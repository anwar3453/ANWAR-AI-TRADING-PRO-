import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity, TrendingUp, TrendingDown, ShieldCheck, Cpu, BarChart2,
  Layers, Terminal, Lock, Power, AlertTriangle, CheckCircle2,
  RefreshCw, Sliders, Download, Square, DollarSign, Clock,
  FileCode, Check, Eye, EyeOff, X, User, Zap, Copy, FolderGit2
} from 'lucide-react';
import { TradingChart, Candle, ChartIndicators } from './components/TradingChart';

const SYMBOLS = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'XAGUSD'] as const;

interface PairSignal {
  symbol: string;
  price: number;
  decimals: number;
  changePct: number;
  ema9: number;
  ema21: number;
  ema50: number;
  rsi: number;
  atr: number;
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  entry: number;
  sl: number;
  tp: number;
  spreadPts: number;
  macdHist?: number;
  setupQuality?: 'A+' | 'A' | 'WAIT';
  rationale: string;
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<'splash' | 'login' | 'dashboard'>('splash');
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'ai_center' | 'chart' | 'positions' | 'history' | 'analytics' | 'settings' | 'risk' | 'mt5' | 'account' | 'code'
  >('dashboard');

  const [accountNumber, setAccountNumber] = useState('88492104');
  const [password, setPassword] = useState('********');
  const [showPassword, setShowPassword] = useState(false);
  const [serverName, setServerName] = useState('Exness-MT5Trial');

  const [state, setState] = useState<any>({
    connected: true,
    server: 'Exness-MT5Trial',
    account: 'DEMO #88492104',
    broker: 'Exness Technologies Ltd',
    balance: 10450.75,
    equity: 10450.75,
    dailyProfit: 169.65,
    totalProfit: 2450.40,
    winRate: 84.2,
    totalTrades: 142,
    winningTrades: 120,
    losingTrades: 22,
    currentSpread: 1.2,
    marketDirection: 'BULLISH (M1 Scalp Active)',
    autoTrading: false,
    autoLot: true,
    autoSlTp: true,
    autoManageAccount: true,
    riskPercent: 1.0,
    lotSize: 0.10,
    positionsPerTrade: 10,
    maxPositions: 20,
    autoScanAllPairs: true,
    minConfidence: 80,
    htfFilter: true,
    useBreakEven: true,
    useTrailingStop: true,
    maxDailyLoss: 3.0,
    stopLossPips: 18,
    takeProfitPips: 28,
    activeSymbol: 'XAUUSD',
  });

  const [openPositions, setOpenPositions] = useState<any[]>([]);
  const [tradeHistory, setTradeHistory] = useState<any[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('XAUUSD');
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>('1m');

  // Real market candles & indicators
  const [candles, setCandles] = useState<Candle[]>([]);
  const [indicators, setIndicators] = useState<ChartIndicators | null>(null);
  const [allSignals, setAllSignals] = useState<PairSignal[]>([]);
  const [aiAnalysis, setAiAnalysis] = useState<any>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  const [mq5CodeContent, setMq5CodeContent] = useState('');
  const [flutterCodeContent, setFlutterCodeContent] = useState('');
  const [workflowCodeContent, setWorkflowCodeContent] = useState('');
  const [activeCodeTab, setActiveCodeTab] = useState<'all' | 'mq5' | 'flutter' | 'workflow'>('all');
  const [githubFiles, setGithubFiles] = useState<Array<{ path: string; size: number; content: string }>>([]);
  const [selectedGithubFile, setSelectedGithubFile] = useState<string>('README.md');
  const [copiedFile, setCopiedFile] = useState(false);

  const triggerNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        setOpenPositions(data.openPositions);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/history');
      const data = await res.json();
      if (data.success) setTradeHistory(data.history);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchChartCandles = useCallback(async () => {
    try {
      const res = await fetch(`/api/market/candles?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${encodeURIComponent(selectedTimeframe)}`);
      const data = await res.json();
      if (data.success) {
        setCandles(data.candles);
        setIndicators(data.indicators);
      }
    } catch (e) {
      console.error(e);
    }
  }, [selectedSymbol, selectedTimeframe]);

  const fetchAllSignals = useCallback(async () => {
    try {
      const res = await fetch(`/api/market/signals?timeframe=${encodeURIComponent(selectedTimeframe)}`);
      const data = await res.json();
      if (data.success) {
        setAllSignals(data.signals);
      }
    } catch (e) {
      console.error(e);
    }
  }, [selectedTimeframe]);

  const fetchCodeArtifacts = useCallback(async () => {
    try {
      const [mq5, flutter, workflow, gh] = await Promise.all([
        fetch('/api/code/mq5').then((r) => r.text()),
        fetch('/api/code/flutter').then((r) => r.text()),
        fetch('/api/code/workflow').then((r) => r.text()),
        fetch('/api/github-files').then((r) => r.json()).catch(() => null),
      ]);
      setMq5CodeContent(mq5);
      setFlutterCodeContent(flutter);
      setWorkflowCodeContent(workflow);
      if (gh?.success && Array.isArray(gh.files)) {
        setGithubFiles(gh.files);
        setSelectedGithubFile((prev) =>
          gh.files.some((f: { path: string }) => f.path === prev) ? prev : gh.files[0]?.path || 'README.md'
        );
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  // Initial load + periodic polling for positions, status, and history
  useEffect(() => {
    fetchStatus();
    fetchHistory();
    fetchCodeArtifacts();
    const statusTimer = setInterval(() => {
      fetchStatus();
      fetchHistory();
    }, 2500);
    return () => clearInterval(statusTimer);
  }, [fetchStatus, fetchHistory, fetchCodeArtifacts]);

  // Real-time chart candles + all-pair signals polling
  useEffect(() => {
    fetchChartCandles();
    fetchAllSignals();
    const marketTimer = setInterval(() => {
      fetchChartCandles();
      fetchAllSignals();
    }, 2000);
    return () => clearInterval(marketTimer);
  }, [fetchChartCandles, fetchAllSignals]);

  const toggleAutoTrading = async () => {
    try {
      const res = await fetch('/api/toggle-autotrading', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeSymbol: selectedSymbol }),
      });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        triggerNotification(`Auto Trading ${data.autoTrading ? 'ON' : 'OFF'} (${selectedSymbol})`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const emergencyStop = async () => {
    try {
      const res = await fetch('/api/emergency-stop', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        setOpenPositions(data.openPositions);
        setTradeHistory(data.history);
        triggerNotification(data.message);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const closeAllPositions = async () => {
    try {
      const res = await fetch('/api/close-all', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        setOpenPositions(data.openPositions);
        setTradeHistory(data.history);
        triggerNotification(data.message);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const closeSinglePosition = async (id: string) => {
    try {
      const res = await fetch('/api/close-position', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        setOpenPositions(data.openPositions);
        setTradeHistory(data.history);
        triggerNotification(`Closed ${data.closed.symbol} (${data.closed.profit >= 0 ? '+' : ''}$${data.closed.profit.toFixed(2)})`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const depositDemo = async () => {
    try {
      const res = await fetch('/api/deposit-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 1000 }),
      });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        triggerNotification(data.message);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const executeManualTrade = async (type: 'BUY' | 'SELL', symbolOverride?: string) => {
    const targetSymbol = symbolOverride || selectedSymbol;
    const batchCount = Math.max(1, Number(state.positionsPerTrade || 1));
    try {
      const res = await fetch('/api/execute-trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: targetSymbol,
          type,
          lots: state.lotSize,
          count: batchCount,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setOpenPositions(data.openPositions);
        setState(data.state);
        const openedCount = data.count || data.positions?.length || 1;
        triggerNotification(
          `Opened ${openedCount}x ${type} ${targetSymbol} @ ${data.position.openPrice} (${data.position.lots} lots each)`
        );
      } else {
        triggerNotification(data.message || 'Trade rejected');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const runAiAnalysis = async () => {
    setLoadingAi(true);
    try {
      const res = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: selectedSymbol, timeframe: selectedTimeframe }),
      });
      const data = await res.json();
      if (data.success) {
        setAiAnalysis(data.analysis);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingAi(false);
    }
  };

  const updateSettings = async (newSettings: any) => {
    try {
      const res = await fetch('/api/update-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings),
      });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
        triggerNotification('Settings updated');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSelectSymbol = (sym: string) => {
    setSelectedSymbol(sym);
    setAiAnalysis(null);
    updateSettings({ activeSymbol: sym });
  };

  const activeSignal = allSignals.find((s) => s.symbol === selectedSymbol) || null;
  const displayPrice = indicators?.price ?? activeSignal?.price ?? 0;
  const displayDecimals = indicators?.decimals ?? activeSignal?.decimals ?? 2;

  if (currentScreen === 'splash') {
    return (
      <div className="min-h-screen bg-[#0A0B0E] text-white flex flex-col items-center justify-center p-6 select-none">
        <div className="relative mb-8">
          <div className="absolute -inset-1 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#8C7355] blur-md opacity-75 animate-pulse"></div>
          <div className="relative w-28 h-28 rounded-full bg-[#131722] border-2 border-[#D4AF37] flex items-center justify-center shadow-2xl">
            <Activity className="w-14 h-14 text-[#D4AF37]" />
          </div>
        </div>
        <div className="text-center space-y-3">
          <div className="inline-block px-3 py-1 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#D4AF37] text-xs font-semibold tracking-widest uppercase">
            Complete AI HFT Scalping System
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-wider bg-gradient-to-r from-white via-[#F3E5AB] to-[#D4AF37] bg-clip-text text-transparent">
            ANWAR AI TRADING PRO
          </h1>
          <p className="text-gray-400 text-sm max-w-md mx-auto">
            Live MetaTrader 5 M1 Candle Scalper with real-time market feeds, EMA 9/21/50 + RSI(14) signals across all pairs.
          </p>
        </div>
        <div className="mt-10 w-full max-w-xs space-y-3">
          <button
            onClick={() => setCurrentScreen('login')}
            className="w-full py-4 rounded-xl font-bold bg-gradient-to-r from-[#D4AF37] to-[#AA8C2C] text-[#0A0B0E] shadow-lg shadow-[#D4AF37]/20 hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Power className="w-5 h-5" /> Launch MT5 Demo Terminal
          </button>
        </div>
        <div className="mt-8 text-xs text-gray-500 text-center">
          DEMO MODE ONLY • Exness MetaTrader 5 • Real Money Locked
        </div>
      </div>
    );
  }

  if (currentScreen === 'login') {
    return (
      <div className="min-h-screen bg-[#0A0B0E] text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#131722] border border-[#D4AF37]/30 rounded-2xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">MT5 Secure Login</h2>
              <p className="text-xs text-gray-400">Exness Demo Account Connection</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs text-gray-400 block mb-1 font-medium">Broker Server</label>
              <select
                value={serverName}
                onChange={(e) => setServerName(e.target.value)}
                className="w-full bg-[#1E222D] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="Exness-MT5Trial">Exness-MT5Trial (Demo Server)</option>
                <option value="Exness-MT5Real">Exness-MT5Real (Locked)</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-gray-400 block mb-1 font-medium">MT5 Account Number</label>
              <div className="relative">
                <span className="absolute left-4 top-3.5 text-gray-500 text-sm">#</span>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  className="w-full bg-[#1E222D] border border-gray-700 rounded-xl pl-8 pr-4 py-3 text-white text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-gray-400 block mb-1 font-medium">Master / Investor Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#1E222D] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-3.5 text-gray-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-200">
                Initial configuration is set to <strong className="text-white">DEMO ONLY</strong>. Real-money live trading is securely locked.
              </p>
            </div>

            <button
              onClick={() => {
                setCurrentScreen('dashboard');
                setActiveTab('chart');
                triggerNotification('Connected to Exness MT5 Demo Live Feed');
              }}
              className="w-full py-4 rounded-xl font-bold bg-gradient-to-r from-[#D4AF37] to-[#AA8C2C] text-[#0A0B0E] shadow-lg shadow-[#D4AF37]/20 hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <Lock className="w-4 h-4" /> Connect & Launch Terminal
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-white flex flex-col font-sans select-none pb-16 md:pb-0">
      {notification && (
        <div className="fixed top-16 right-4 z-50 bg-[#1E222D] border border-[#D4AF37] text-white px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2.5 max-w-xs">
          <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span className="text-xs font-medium">{notification}</span>
        </div>
      )}

      {/* Compact Top Header */}
      <header className="bg-[#131722] border-b border-[#2A2E39] px-3 sm:px-4 py-2.5 flex items-center justify-between sticky top-0 z-40 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#D4AF37] to-[#AA8C2C] flex items-center justify-center text-[#0A0B0E] font-black text-base shrink-0">
            A
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold tracking-wide text-xs sm:text-sm bg-gradient-to-r from-white to-[#D4AF37] bg-clip-text text-transparent truncate">
                ANWAR AI PRO
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9px] bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30 shrink-0">
                DEMO
              </span>
            </div>
            <div className="text-[10px] text-gray-400 flex items-center gap-1.5 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
              <span className="truncate">${state.equity.toLocaleString()} Equity</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={toggleAutoTrading}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
              state.autoTrading
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'bg-[#1E222D] text-gray-300 border border-gray-700'
            }`}
          >
            <Power className="w-3 h-3" />
            <span>{state.autoTrading ? 'AUTO ON' : 'AUTO OFF'}</span>
          </button>

          <button
            onClick={emergencyStop}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white shadow cursor-pointer flex items-center gap-1"
          >
            <Square className="w-3 h-3 fill-current" /> STOP
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Desktop Sidebar + Horizontal Tablet Nav */}
        <nav className="hidden md:flex w-60 bg-[#131722] border-r border-[#2A2E39] p-3 flex-col gap-1 overflow-y-auto shrink-0">
          <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider px-3 py-1">
            Main Navigation
          </div>
          {[
            { id: 'dashboard', label: 'Dashboard', icon: BarChart2 },
            { id: 'chart', label: 'Live Chart & Signals', icon: TrendingUp },
            { id: 'ai_center', label: 'All-Pairs Signal Scanner', icon: Cpu },
            { id: 'positions', label: `Open Positions (${openPositions.length})`, icon: Layers },
            { id: 'history', label: 'Trade History', icon: Clock },
            { id: 'analytics', label: 'Performance Analytics', icon: Activity },
            { id: 'settings', label: 'Strategy Settings', icon: Sliders },
            { id: 'risk', label: 'Risk Management', icon: ShieldCheck },
            { id: 'mt5', label: 'MT5 Connection', icon: Terminal },
            { id: 'account', label: 'Account Settings', icon: User },
            { id: 'code', label: 'GitHub Bundle (All Files)', icon: FolderGit2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all shrink-0 cursor-pointer ${
                  isActive ? 'bg-[#D4AF37] text-[#0A0B0E] font-bold shadow-md' : 'text-gray-400 hover:text-white hover:bg-[#1E222D]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#0A0B0E]' : 'text-[#D4AF37]'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Main Content */}
        <main className="flex-1 bg-[#0A0B0E] overflow-y-auto p-3 sm:p-5 space-y-4">
          {/* TAB: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4">
                  <div className="text-[11px] text-gray-400 mb-1">Balance</div>
                  <div className="text-lg sm:text-2xl font-black text-white">${state.balance.toLocaleString()}</div>
                  <div className="mt-1 text-[10px] text-emerald-400">Exness MT5 Demo</div>
                </div>

                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4">
                  <div className="text-[11px] text-gray-400 mb-1">Equity</div>
                  <div className="text-lg sm:text-2xl font-black text-[#D4AF37]">${state.equity.toLocaleString()}</div>
                  <div className="mt-1 text-[10px] text-gray-400">
                    Floating:{' '}
                    <span className={state.equity - state.balance >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {state.equity - state.balance >= 0 ? '+' : ''}${(state.equity - state.balance).toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4">
                  <div className="text-[11px] text-gray-400 mb-1">Daily Profit</div>
                  <div className={`text-lg sm:text-2xl font-black ${state.dailyProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {state.dailyProfit >= 0 ? '+' : ''}${state.dailyProfit.toFixed(2)}
                  </div>
                  <div className="mt-1 text-[10px] text-gray-400">Max Daily Loss: {state.maxDailyLoss}%</div>
                </div>

                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4">
                  <div className="text-[11px] text-gray-400 mb-1">Win Rate</div>
                  <div className="text-lg sm:text-2xl font-black text-[#F3E5AB]">{state.winRate}%</div>
                  <div className="mt-1 text-[10px] text-gray-400">
                    {state.winningTrades}W / {state.losingTrades}L
                  </div>
                </div>
              </div>

              {/* Live Multi-Pair Signal Cards right on Dashboard */}
              <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-[#D4AF37]" /> Live Market Signals (All Pairs)
                  </h3>
                  <button onClick={() => setActiveTab('chart')} className="text-xs text-blue-400 font-bold cursor-pointer">
                    Open Chart →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {allSignals.map((sig) => (
                    <div
                      key={sig.symbol}
                      onClick={() => {
                        handleSelectSymbol(sig.symbol);
                        setActiveTab('chart');
                      }}
                      className="p-3 rounded-xl bg-[#0d111a] border border-[#2A2E39] hover:border-blue-500/50 transition-all cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm">{sig.symbol}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                              sig.signal === 'BUY'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : sig.signal === 'SELL'
                                  ? 'bg-rose-500/20 text-rose-400'
                                  : 'bg-blue-500/20 text-blue-400'
                            }`}
                          >
                            {sig.signal} ({sig.confidence}%)
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-gray-400 mt-1">
                          Price: <span className="text-white font-bold">{sig.price.toFixed(sig.decimals)}</span> · RSI {sig.rsi}
                        </div>
                      </div>
                      <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => executeManualTrade('BUY', sig.symbol)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                        >
                          BUY x{state.positionsPerTrade ?? 10}
                        </button>
                        <button
                          onClick={() => executeManualTrade('SELL', sig.symbol)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                        >
                          SELL x{state.positionsPerTrade ?? 10}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Active Scalp Positions */}
              <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#D4AF37]" /> Active Positions ({openPositions.length}/{state.maxPositions})
                  </h4>
                  {openPositions.length > 0 && (
                    <button onClick={closeAllPositions} className="text-xs text-rose-400 font-bold cursor-pointer">
                      Close All
                    </button>
                  )}
                </div>

                {openPositions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-500">
                    No open positions. Tap BUY/SELL or turn AUTO ON to start M1 scalping.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {openPositions.map((pos) => (
                      <div key={pos.id} className="p-3 rounded-xl bg-[#0d111a] border border-[#2A2E39] flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">{pos.symbol}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${pos.type === 'BUY' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                              {pos.type} {pos.lots}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-400 font-mono mt-0.5">
                            Open: {pos.openPrice} → Now: {pos.currentPrice}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className={`font-bold font-mono ${pos.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {pos.profit >= 0 ? '+' : ''}${pos.profit.toFixed(2)}
                          </span>
                          <button
                            onClick={() => closeSinglePosition(pos.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#1E222D] hover:bg-rose-600 text-gray-200 hover:text-white text-[10px] font-bold cursor-pointer"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: LIVE CHART & SIGNALS */}
          {activeTab === 'chart' && (
            <div className="space-y-3">
              {/* Control Bar */}
              <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={toggleAutoTrading}
                    className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                      state.autoTrading ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-[#0d111a] text-gray-300 border border-gray-700'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {state.autoTrading ? 'AUTO: ON' : 'AUTO: OFF'}
                  </button>

                  <button
                    onClick={emergencyStop}
                    className="px-3 py-2 rounded-xl text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" /> EMERGENCY STOP
                  </button>

                  <button
                    onClick={closeAllPositions}
                    className="px-3 py-2 rounded-xl text-[11px] font-bold bg-[#0d111a] hover:bg-gray-800 text-gray-200 border border-gray-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> CLOSE ALL ({openPositions.length})
                  </button>

                  <button
                    onClick={() => executeManualTrade('BUY')}
                    className="px-3 py-2 rounded-xl text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <TrendingUp className="w-3.5 h-3.5" /> BUY x{state.positionsPerTrade ?? 10} ({Number(state.lotSize).toFixed(2)})
                  </button>

                  <button
                    onClick={() => executeManualTrade('SELL')}
                    className="px-3 py-2 rounded-xl text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <TrendingDown className="w-3.5 h-3.5" /> SELL x{state.positionsPerTrade ?? 10} ({Number(state.lotSize).toFixed(2)})
                  </button>

                  <button
                    onClick={depositDemo}
                    className="px-3 py-2 rounded-xl text-[11px] font-bold bg-[#0d111a] hover:bg-gray-800 text-[#D4AF37] border border-[#D4AF37]/40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5" /> +$1,000 DEMO
                  </button>

                  <div className="flex bg-[#0d111a] rounded-xl p-0.5 border border-gray-700 ml-auto">
                    <button className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-[10px]">DEMO</button>
                    <button
                      onClick={() => triggerNotification('Real account is locked in Demo Mode')}
                      className="px-2.5 py-1 rounded-lg text-gray-400 font-bold text-[10px] hover:text-white cursor-pointer"
                    >
                      REAL
                    </button>
                  </div>
                </div>

                {/* Auto Lot & Simultaneous Position Batch Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2A2E39]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => updateSettings({ autoLot: !state.autoLot })}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border flex items-center gap-1.5 ${
                        state.autoLot
                          ? 'bg-[#D4AF37]/20 text-[#F3E5AB] border-[#D4AF37]/50'
                          : 'bg-[#0d111a] text-gray-300 border-gray-700'
                      }`}
                    >
                      <Sliders className="w-3 h-3 text-[#D4AF37]" />
                      {state.autoLot ? `AUTO LOT: ${Number(state.lotSize).toFixed(2)}` : 'MANUAL LOT'}
                    </button>

                    <div className="flex items-center bg-[#0d111a] border border-gray-700 rounded-lg overflow-hidden">
                      <button
                        onClick={() =>
                          updateSettings({
                            autoLot: false,
                            lotSize: Math.max(0.01, Number((Number(state.lotSize) - 0.05).toFixed(2))),
                          })
                        }
                        className="px-2 py-1 text-xs font-bold text-gray-300 hover:bg-gray-800 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2 text-[11px] font-mono font-bold text-white">
                        {Number(state.lotSize).toFixed(2)}
                      </span>
                      <button
                        onClick={() =>
                          updateSettings({
                            autoLot: false,
                            lotSize: Math.min(5.0, Number((Number(state.lotSize) + 0.05).toFixed(2))),
                          })
                        }
                        className="px-2 py-1 text-xs font-bold text-gray-300 hover:bg-gray-800 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold text-gray-400 uppercase">Positions:</span>
                    {[1, 3, 5, 10, 15, 20].map((cnt) => (
                      <button
                        key={cnt}
                        onClick={() => updateSettings({ positionsPerTrade: cnt })}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          Number(state.positionsPerTrade) === cnt
                            ? 'bg-blue-600 text-white'
                            : 'bg-[#0d111a] text-gray-400 border border-gray-700 hover:text-white'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={state.positionsPerTrade ?? 10}
                      onChange={(e) => updateSettings({ positionsPerTrade: e.target.value })}
                      className="w-12 bg-[#0d111a] border border-gray-700 rounded-lg px-1.5 py-1 text-[11px] font-mono text-white text-center"
                      aria-label="Custom positions count"
                    />
                  </div>
                </div>
              </div>

              {/* Symbol Selector Chips with Live Prices */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {SYMBOLS.map((sym) => {
                  const sInfo = allSignals.find((x) => x.symbol === sym);
                  const isSelected = selectedSymbol === sym;
                  return (
                    <button
                      key={sym}
                      onClick={() => handleSelectSymbol(sym)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0 transition-all flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                          : 'bg-[#131722] text-gray-300 border border-[#2A2E39] hover:border-blue-500/40'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{sym}</span>
                      {sInfo && (
                        <span className={`text-[10px] font-mono ${isSelected ? 'text-blue-100' : 'text-gray-400'}`}>
                          {sInfo.price.toFixed(sInfo.decimals)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Real Interactive TradingView-Style Canvas Chart */}
              <TradingChart
                symbol={selectedSymbol}
                timeframe={selectedTimeframe}
                candles={candles}
                indicators={indicators}
                openPositions={openPositions}
                onTimeframeChange={(tf) => setSelectedTimeframe(tf)}
              />

              {/* AI M1 Signal Engine Card for Selected Symbol */}
              <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-white">AI Signal Engine — {selectedSymbol}</h4>
                    <p className="text-[11px] text-gray-400">
                      {selectedSymbol} · {selectedTimeframe} · Live Market Feed
                    </p>
                  </div>
                  <button
                    onClick={runAiAnalysis}
                    disabled={loadingAi}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow"
                  >
                    {loadingAi ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
                    Analyze AI
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 bg-[#0d111a] rounded-xl border border-[#2A2E39]">
                  <div className="flex items-center gap-3">
                    <Activity
                      className={`w-6 h-6 ${
                        (indicators?.signal || activeSignal?.signal) === 'BUY'
                          ? 'text-emerald-400'
                          : (indicators?.signal || activeSignal?.signal) === 'SELL'
                            ? 'text-rose-400'
                            : 'text-blue-400'
                      }`}
                    />
                    <div>
                      <div className="text-lg font-black text-white flex items-center gap-2">
                        <span>{indicators?.signal || activeSignal?.signal || 'HOLD'}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            (indicators?.setupQuality || activeSignal?.setupQuality) === 'A+'
                              ? 'bg-amber-500/20 text-[#F3E5AB] border border-[#D4AF37]/40'
                              : (indicators?.setupQuality || activeSignal?.setupQuality) === 'A'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-gray-700/40 text-gray-300 border border-gray-600/40'
                          }`}
                        >
                          {(indicators?.setupQuality || activeSignal?.setupQuality || 'WAIT') === 'WAIT'
                            ? 'FILTERED (WAIT)'
                            : `${indicators?.setupQuality || activeSignal?.setupQuality} SNIPER`}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-400">
                        EMA 9/21/50 + MACD + RSI(14) + 5m HTF · Min {state.minConfidence ?? 80}%
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-gray-400">Confluence</div>
                    <div className="text-lg font-black text-blue-400">{indicators?.confidence ?? activeSignal?.confidence ?? 0}%</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 bg-[#0d111a] rounded-xl border border-[#2A2E39]">
                    <div className="text-[10px] text-gray-400">EMA 9 Entry</div>
                    <div className="text-xs sm:text-sm font-bold font-mono text-white mt-0.5">
                      {displayPrice ? displayPrice.toFixed(displayDecimals) : '-'}
                    </div>
                  </div>
                  <div className="p-3 bg-[#0d111a] rounded-xl border border-[#2A2E39]">
                    <div className="text-[10px] text-gray-400">
                      {state.autoSlTp ? 'Auto SL (EMA 50)' : 'Stop Loss'}
                    </div>
                    <div className="text-xs sm:text-sm font-bold font-mono text-rose-400 mt-0.5">
                      {indicators ? indicators.sl.toFixed(displayDecimals) : '-'}
                    </div>
                  </div>
                  <div className="p-3 bg-[#0d111a] rounded-xl border border-[#2A2E39]">
                    <div className="text-[10px] text-gray-400">
                      {state.autoSlTp ? 'Auto TP (1:2)' : 'Take Profit'}
                    </div>
                    <div className="text-xs sm:text-sm font-bold font-mono text-emerald-400 mt-0.5">
                      {indicators ? indicators.tp.toFixed(displayDecimals) : '-'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 font-mono">
                  <span>
                    EMA9/21/50: {indicators ? `${indicators.ema9.toFixed(displayDecimals)} / ${indicators.ema21.toFixed(displayDecimals)} / ${indicators.ema50.toFixed(displayDecimals)}` : '-'}
                  </span>
                  <span>RSI(14): {indicators?.rsi ?? '-'}</span>
                  <span>MACD: {indicators?.macdHist ?? '-'}</span>
                  <span>ATR(14): {indicators ? indicators.atr.toFixed(displayDecimals) : '-'}</span>
                </div>

                {(aiAnalysis?.summary || indicators?.rationale) && (
                  <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-gray-200 leading-relaxed">
                    {aiAnalysis?.summary || indicators?.rationale}
                  </div>
                )}

                {indicators && indicators.signal !== 'HOLD' ? (
                  <button
                    onClick={() => executeManualTrade(indicators.signal as 'BUY' | 'SELL')}
                    className={`w-full py-3 rounded-xl font-bold text-xs text-white cursor-pointer shadow-lg flex items-center justify-center gap-2 ${
                      indicators.signal === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    <Zap className="w-4 h-4" /> Execute {indicators.setupQuality || 'A'} {indicators.signal} x{state.positionsPerTrade ?? 10} on {selectedSymbol} @ {displayPrice.toFixed(displayDecimals)}
                  </button>
                ) : (
                  <div className="w-full py-2.5 px-3 rounded-xl bg-[#0d111a] border border-gray-800 text-center text-[11px] text-amber-300 font-semibold">
                    High Win-Rate Filter Active: Waiting for A+ Signal ({indicators?.confidence ?? 0}% / {state.minConfidence ?? 80}% required)
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: AI CENTER (ALL-PAIRS SIGNAL SCANNER) */}
          {activeTab === 'ai_center' && (
            <div className="space-y-4">
              <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                      <Cpu className="w-5 h-5 text-[#D4AF37]" /> All-Pairs Live AI Signal Scanner
                    </h3>
                    <p className="text-xs text-gray-400">Real-time EMA 9/21/50 + RSI(14) + ATR(14) signals for every pair</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedTimeframe}
                      onChange={(e) => setSelectedTimeframe(e.target.value)}
                      className="bg-[#0d111a] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white"
                    >
                      {['1m', '5m', '15m', '30m', '1h', '4h', '1d'].map((tf) => (
                        <option key={tf} value={tf}>{tf.toUpperCase()}</option>
                      ))}
                    </select>
                    <button
                      onClick={fetchAllSignals}
                      className="px-3.5 py-2 rounded-xl bg-[#D4AF37] text-[#0A0B0E] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {allSignals.map((sig) => (
                    <div key={sig.symbol} className="p-4 rounded-2xl bg-[#0d111a] border border-[#2A2E39] space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-black text-white">{sig.symbol}</span>
                          <span className="text-xs font-mono text-[#D4AF37]">{sig.price.toFixed(sig.decimals)}</span>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                            sig.signal === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : sig.signal === 'SELL'
                                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                          }`}
                        >
                          {sig.signal} · {sig.confidence}%
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                        <div className="p-2 rounded-lg bg-[#131722]">
                          <div className="text-gray-500">Entry</div>
                          <div className="text-white font-bold">{sig.entry.toFixed(sig.decimals)}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-[#131722]">
                          <div className="text-gray-500">SL</div>
                          <div className="text-rose-400 font-bold">{sig.sl.toFixed(sig.decimals)}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-[#131722]">
                          <div className="text-gray-500">TP</div>
                          <div className="text-emerald-400 font-bold">{sig.tp.toFixed(sig.decimals)}</div>
                        </div>
                      </div>

                      <div className="text-[11px] text-gray-400">{sig.rationale}</div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            handleSelectSymbol(sig.symbol);
                            setActiveTab('chart');
                          }}
                          className="flex-1 py-2 rounded-xl bg-[#1E222D] hover:bg-[#2A2E39] text-white text-xs font-bold cursor-pointer"
                        >
                          Open Chart
                        </button>
                        <button
                          onClick={() => executeManualTrade('BUY', sig.symbol)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          BUY x{state.positionsPerTrade ?? 10}
                        </button>
                        <button
                          onClick={() => executeManualTrade('SELL', sig.symbol)}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                          SELL x{state.positionsPerTrade ?? 10}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: OPEN POSITIONS */}
          {activeTab === 'positions' && (
            <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Layers className="w-5 h-5 text-[#D4AF37]" /> Open Positions ({openPositions.length}/{state.maxPositions})
                  </h3>
                  <p className="text-xs text-gray-400">Live floating P&L updated from real market ticks</p>
                </div>
                {openPositions.length > 0 && (
                  <button onClick={closeAllPositions} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer">
                    Close All
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#2A2E39] text-gray-400 font-medium">
                      <th className="pb-3">Symbol</th>
                      <th className="pb-3">Type</th>
                      <th className="pb-3">Lots</th>
                      <th className="pb-3">Open</th>
                      <th className="pb-3">Current</th>
                      <th className="pb-3">SL / TP</th>
                      <th className="pb-3">Profit</th>
                      <th className="pb-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A2E39]/50">
                    {openPositions.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-gray-500">
                          No open positions active right now.
                        </td>
                      </tr>
                    ) : (
                      openPositions.map((pos) => (
                        <tr key={pos.id} className="hover:bg-[#1E222D]/40">
                          <td className="py-3 font-bold text-white">{pos.symbol}</td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded font-bold ${pos.type === 'BUY' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                              {pos.type}
                            </span>
                          </td>
                          <td className="py-3 text-gray-300">{pos.lots}</td>
                          <td className="py-3 font-mono text-gray-300">{pos.openPrice}</td>
                          <td className="py-3 font-mono text-white">{pos.currentPrice}</td>
                          <td className="py-3 font-mono text-gray-400 text-[11px]">
                            {pos.sl} / {pos.tp}
                          </td>
                          <td className={`py-3 font-bold font-mono ${pos.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {pos.profit >= 0 ? '+' : ''}${pos.profit.toFixed(2)}
                          </td>
                          <td className="py-3">
                            <button
                              onClick={() => closeSinglePosition(pos.id)}
                              className="px-2.5 py-1 rounded bg-rose-600/20 text-rose-400 hover:bg-rose-600 hover:text-white font-bold cursor-pointer"
                            >
                              Close
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: TRADE HISTORY */}
          {activeTab === 'history' && (
            <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#D4AF37]" /> Trade History
                </h3>
                <div className="text-xs text-gray-400">
                  Total Profit: <span className="text-emerald-400 font-bold">+${state.totalProfit.toFixed(2)}</span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#2A2E39] text-gray-400 font-medium">
                      <th className="pb-3">Symbol</th>
                      <th className="pb-3">Type</th>
                      <th className="pb-3">Lots</th>
                      <th className="pb-3">Open</th>
                      <th className="pb-3">Close</th>
                      <th className="pb-3">Profit</th>
                      <th className="pb-3">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A2E39]/50">
                    {tradeHistory.map((h) => (
                      <tr key={h.id} className="hover:bg-[#1E222D]/40">
                        <td className="py-3 font-bold text-white">{h.symbol}</td>
                        <td className="py-3">
                          <span className={`px-2 py-0.5 rounded font-bold ${h.type === 'BUY' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                            {h.type}
                          </span>
                        </td>
                        <td className="py-3 text-gray-300">{h.lots}</td>
                        <td className="py-3 font-mono text-gray-300">{h.openPrice}</td>
                        <td className="py-3 font-mono text-gray-300">{h.closePrice}</td>
                        <td className={`py-3 font-bold font-mono ${h.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {h.profit >= 0 ? '+' : ''}${h.profit.toFixed(2)}
                        </td>
                        <td className="py-3 text-gray-400">{h.time}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-5">
                  <div className="text-xs text-gray-400 mb-1">Actual Win Rate</div>
                  <div className="text-3xl font-black text-[#D4AF37]">{state.winRate}%</div>
                  <div className="text-xs text-emerald-400 mt-2">Target: 80%+</div>
                </div>
                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-5">
                  <div className="text-xs text-gray-400 mb-1">Profit Factor</div>
                  <div className="text-3xl font-black text-emerald-400">3.42</div>
                  <div className="text-xs text-gray-500 mt-2">Gross Profit / Gross Loss</div>
                </div>
                <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-5">
                  <div className="text-xs text-gray-400 mb-1">Maximum Drawdown</div>
                  <div className="text-3xl font-black text-rose-400">1.8%</div>
                  <div className="text-xs text-gray-500 mt-2">Max Daily Loss Limit: {state.maxDailyLoss}%</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: STRATEGY SETTINGS */}
          {activeTab === 'settings' && (
            <div className="max-w-2xl bg-[#131722] border border-[#2A2E39] rounded-2xl p-6 space-y-5">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Sliders className="w-5 h-5 text-[#D4AF37]" /> M1 Scalping Strategy Settings
              </h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 bg-[#0d111a] border border-[#2A2E39] rounded-xl">
                  <div>
                    <div className="text-sm font-bold text-white">Auto Dynamic Lot Sizing</div>
                    <div className="text-xs text-gray-400">Bot automatically increases or reduces lot based on equity, ATR & confidence</div>
                  </div>
                  <button
                    onClick={() => updateSettings({ autoLot: !state.autoLot })}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      state.autoLot ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-[#1E222D] text-gray-300 border border-gray-700'
                    }`}
                  >
                    {state.autoLot ? 'AUTO ON' : 'MANUAL'}
                  </button>
                </div>

                {state.autoLot ? (
                  <div>
                    <label className="text-xs text-gray-400 block mb-1 font-medium">
                      Auto Lot Risk % per Cycle (Current Auto Lot: {Number(state.lotSize).toFixed(2)})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.2"
                      max="5.0"
                      value={state.riskPercent ?? 1.0}
                      onChange={(e) => updateSettings({ riskPercent: e.target.value })}
                      className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-xs text-gray-400 block mb-1 font-medium">Manual Lot Size (0.01 - 5.00)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="5.00"
                      value={state.lotSize}
                      onChange={(e) => updateSettings({ autoLot: false, lotSize: e.target.value })}
                      className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="text-xs text-gray-400 block mb-1 font-medium">
                    Simultaneous Positions Per Entry (1 - 50)
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[1, 3, 5, 10, 15, 20, 30].map((cnt) => (
                      <button
                        key={cnt}
                        onClick={() => updateSettings({ positionsPerTrade: cnt })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                          Number(state.positionsPerTrade) === cnt
                            ? 'bg-[#D4AF37] text-[#0A0B0E]'
                            : 'bg-[#0d111a] text-gray-300 border border-gray-700'
                        }`}
                      >
                        {cnt} Positions
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={state.positionsPerTrade ?? 10}
                    onChange={(e) => updateSettings({ positionsPerTrade: e.target.value })}
                    className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                  />
                </div>

                <div>
                  <label className="text-xs text-gray-400 block mb-1 font-medium">Max Total Open Positions Limit (1 - 50)</label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={state.maxPositions}
                    onChange={(e) => updateSettings({ maxPositions: e.target.value })}
                    className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                  />
                </div>

                <div className="flex items-center justify-between p-4 bg-[#0d111a] border border-[#2A2E39] rounded-xl">
                  <div>
                    <div className="text-sm font-bold text-white">All-Pairs Signal Scanner</div>
                    <div className="text-xs text-gray-400">Auto-pick strongest A+ setup across XAUUSD, BTCUSD, ETHUSD, Forex & Silver</div>
                  </div>
                  <button
                    onClick={() => updateSettings({ autoScanAllPairs: !state.autoScanAllPairs })}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      state.autoScanAllPairs ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-[#1E222D] text-gray-300 border border-gray-700'
                    }`}
                  >
                    {state.autoScanAllPairs ? 'ON' : 'ACTIVE PAIR ONLY'}
                  </button>
                </div>

                <div>
                  <label className="text-xs text-gray-400 block mb-1.5 font-medium">
                    High Win-Rate A+ Signal Quality Filter (Min Confidence: {state.minConfidence ?? 80}%)
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { val: 75, label: '75% Balanced' },
                      { val: 80, label: '80% A+ (Rec)' },
                      { val: 85, label: '85% Sniper' },
                      { val: 90, label: '90% Ultra' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        onClick={() => updateSettings({ minConfidence: opt.val })}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold cursor-pointer ${
                          Number(state.minConfidence ?? 80) === opt.val
                            ? 'bg-[#D4AF37] text-[#0A0B0E]'
                            : 'bg-[#0d111a] text-gray-300 border border-gray-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    onClick={() => updateSettings({ autoSlTp: !state.autoSlTp })}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                      state.autoSlTp ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' : 'bg-[#0d111a] border-gray-700 text-gray-400'
                    }`}
                  >
                    <div className="text-xs font-bold">Auto SL (EMA 50) &amp; Auto TP (1:2)</div>
                    <div className="text-[11px] mt-0.5">
                      {state.autoSlTp ? 'ON — SL beyond EMA 50, TP auto 2x' : 'OFF — Manual Pips'}
                    </div>
                  </button>

                  <button
                    onClick={() => updateSettings({ autoManageAccount: !state.autoManageAccount })}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                      state.autoManageAccount ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' : 'bg-[#0d111a] border-gray-700 text-gray-400'
                    }`}
                  >
                    <div className="text-xs font-bold">Auto Account Risk Manager</div>
                    <div className="text-[11px] mt-0.5">
                      {state.autoManageAccount ? 'ON — Risk-based Lot + Drawdown Guard' : 'OFF'}
                    </div>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    onClick={() => updateSettings({ htfFilter: !state.htfFilter })}
                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                      state.htfFilter ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' : 'bg-[#0d111a] border-gray-700 text-gray-400'
                    }`}
                  >
                    <div className="text-xs font-bold">5m HTF Trend Filter</div>
                    <div className="text-[11px] mt-0.5">{state.htfFilter ? 'ON (No Counter-Trend)' : 'OFF'}</div>
                  </button>

                  <button
                    onClick={() => updateSettings({ useBreakEven: !state.useBreakEven })}
                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                      state.useBreakEven ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' : 'bg-[#0d111a] border-gray-700 text-gray-400'
                    }`}
                  >
                    <div className="text-xs font-bold">Auto Break-Even Lock</div>
                    <div className="text-[11px] mt-0.5">{state.useBreakEven ? 'ON (@ 35% TP)' : 'OFF'}</div>
                  </button>

                  <button
                    onClick={() => updateSettings({ useTrailingStop: !state.useTrailingStop })}
                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                      state.useTrailingStop ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300' : 'bg-[#0d111a] border-gray-700 text-gray-400'
                    }`}
                  >
                    <div className="text-xs font-bold">Profit Trailing Stop</div>
                    <div className="text-[11px] mt-0.5">{state.useTrailingStop ? 'ON (@ 55% TP)' : 'OFF'}</div>
                  </button>
                </div>

                {!state.autoSlTp && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-400 block mb-1 font-medium">Manual Stop Loss (Pips)</label>
                      <input
                        type="number"
                        value={state.stopLossPips}
                        onChange={(e) => updateSettings({ stopLossPips: e.target.value })}
                        className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 block mb-1 font-medium">Manual Take Profit (Pips)</label>
                      <input
                        type="number"
                        value={state.takeProfitPips}
                        onChange={(e) => updateSettings({ takeProfitPips: e.target.value })}
                        className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: RISK MANAGEMENT */}
          {activeTab === 'risk' && (
            <div className="max-w-2xl bg-[#131722] border border-[#2A2E39] rounded-2xl p-6 space-y-5">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#D4AF37]" /> Risk Management &amp; Protection
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="text-xs text-gray-400 block mb-1 font-medium">Maximum Daily Loss Limit (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={state.maxDailyLoss}
                    onChange={(e) => updateSettings({ maxDailyLoss: e.target.value })}
                    className="w-full bg-[#0d111a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm"
                  />
                </div>
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-1.5 text-xs text-gray-300">
                  <div className="font-bold text-emerald-400 uppercase">Active Protections</div>
                  <div>• EMA 9 Entry + Automatic SL beyond EMA 50 &amp; 1:2 TP ({state.autoSlTp ? 'ACTIVE' : 'MANUAL'})</div>
                  <div>• Autonomous Account Manager: {state.autoManageAccount ? `ACTIVE (${state.riskPercent ?? 1.0}% batch risk + ${state.maxDailyLoss}% daily guard)` : 'OFF'}</div>
                  <div>• A+ Confluence Sniper Filter: only trades setups &gt;= {state.minConfidence ?? 80}% (EMA 9/21/50 + MACD + RSI + 5m HTF)</div>
                  <div>• Simultaneous entry engine: opens {state.positionsPerTrade ?? 10} positions together (up to {state.maxPositions} max)</div>
                  <div>• Automatic Break-Even Lock (@ 35% TP) &amp; Trailing Stop (@ 55% TP)</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: MT5 CONNECTION */}
          {activeTab === 'mt5' && (
            <div className="max-w-3xl bg-[#131722] border border-[#2A2E39] rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Terminal className="w-5 h-5 text-[#D4AF37]" /> MetaTrader 5 Bridge
                  </h3>
                  <p className="text-xs text-gray-400">Exness Demo Synchronization</p>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold">Online</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-[#0d111a] rounded-xl border border-[#2A2E39]">
                  <div className="text-xs text-gray-400">Broker / Server</div>
                  <div className="text-sm font-bold text-white mt-1">{state.broker}</div>
                  <div className="text-xs text-gray-500">{state.server}</div>
                </div>
                <div className="p-4 bg-[#0d111a] rounded-xl border border-[#2A2E39]">
                  <div className="text-xs text-gray-400">Account Mode</div>
                  <div className="text-sm font-bold text-[#D4AF37] mt-1">DEMO ONLY (Real Locked)</div>
                  <div className="text-xs text-gray-500">{state.account}</div>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('code')}
                className="px-4 py-2.5 rounded-xl bg-[#D4AF37] text-[#0A0B0E] font-bold text-xs cursor-pointer"
              >
                Download MQL5 EA & Flutter Source Code →
              </button>
            </div>
          )}

          {/* TAB: ACCOUNT SETTINGS */}
          {activeTab === 'account' && (
            <div className="max-w-2xl bg-[#131722] border border-[#2A2E39] rounded-2xl p-6 space-y-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <User className="w-5 h-5 text-[#D4AF37]" /> Account Settings
              </h3>
              <div className="p-4 rounded-xl bg-[#0d111a] border border-[#2A2E39] space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-400">Account Number</span>
                  <span className="text-white font-bold">#{accountNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Server</span>
                  <span className="text-white font-bold">{serverName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Real-Money Trading</span>
                  <span className="text-amber-400 font-bold">LOCKED (DEMO ONLY)</span>
                </div>
              </div>
              <button
                onClick={() => setCurrentScreen('login')}
                className="px-4 py-2.5 rounded-xl bg-[#1E222D] hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Switch / Reconnect MT5 Account
              </button>
            </div>
          )}

          {/* TAB: GITHUB REPO & ALL SOURCE CODE DELIVERABLES */}
          {activeTab === 'code' && (() => {
            const activeFileObj =
              githubFiles.find((f) => f.path === selectedGithubFile) || githubFiles[0] || null;
            const displayedCode =
              activeCodeTab === 'all'
                ? activeFileObj?.content || ''
                : activeCodeTab === 'mq5'
                  ? mq5CodeContent
                  : activeCodeTab === 'flutter'
                    ? flutterCodeContent
                    : workflowCodeContent;
            const displayedName =
              activeCodeTab === 'all'
                ? activeFileObj?.path || 'README.md'
                : activeCodeTab === 'mq5'
                  ? 'mt5/AnwarAIScalper.mq5'
                  : activeCodeTab === 'flutter'
                    ? 'flutter_app/lib/main.dart'
                    : '.github/workflows/build-apk.yml';

            const handleCopyCode = async () => {
              if (!displayedCode) return;
              try {
                await navigator.clipboard.writeText(displayedCode);
                setCopiedFile(true);
                triggerNotification(`Copied ${displayedName}`);
                setTimeout(() => setCopiedFile(false), 2000);
              } catch {
                triggerNotification('Copy failed — use Download .zip instead.');
              }
            };

            const handleDownloadSingleFile = () => {
              const blob = new Blob([displayedCode], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = displayedName.split('/').pop() || 'file.txt';
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
            };

            return (
              <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#2A2E39]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-white flex items-center gap-2">
                        <FolderGit2 className="w-5 h-5 text-[#D4AF37]" /> All Project Files — GitHub Ready Bundle
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold">
                        {githubFiles.length} files ready for GitHub
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      Complete React + Express terminal, MQL5 EA, Flutter Android app, and GitHub Actions workflow bundled in one archive.
                    </p>
                  </div>

                  <a
                    href="/api/github-bundle"
                    download="anwar-ai-trading-pro-github.zip"
                    onClick={() => triggerNotification('Downloading complete GitHub .zip archive...')}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#AA8C2C] text-[#0A0B0E] font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg hover:brightness-110 transition-all shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Download All Files (.zip for GitHub)
                  </a>
                </div>

                {/* Quick GitHub Push Guide */}
                <div className="bg-[#0d111a] border border-[#2A2E39] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-bold text-[#D4AF37]">Quick GitHub Upload Commands (unzip then run):</div>
                    <code className="block text-[11px] font-mono text-gray-300 break-all">
                      git init &amp;&amp; git add . &amp;&amp; git commit -m &quot;ANWAR AI TRADING PRO&quot; &amp;&amp; git branch -M main &amp;&amp; git push -u origin main
                    </code>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          'git init && git add . && git commit -m "ANWAR AI TRADING PRO" && git branch -M main && git push -u origin main'
                        );
                        triggerNotification('GitHub commands copied!');
                      } catch {
                        triggerNotification('Unable to copy automatically.');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#1E222D] hover:bg-[#2A2E39] text-gray-200 text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-center"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#D4AF37]" /> Copy Git Cmds
                  </button>
                </div>

                {/* Filter Tabs */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setActiveCodeTab('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${activeCodeTab === 'all' ? 'bg-[#D4AF37] text-[#0A0B0E]' : 'bg-[#0d111a] text-gray-300'}`}
                  >
                    All Project Files ({githubFiles.length})
                  </button>
                  <button
                    onClick={() => setActiveCodeTab('mq5')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${activeCodeTab === 'mq5' ? 'bg-[#D4AF37] text-[#0A0B0E]' : 'bg-[#0d111a] text-gray-300'}`}
                  >
                    AnwarAIScalper.mq5
                  </button>
                  <button
                    onClick={() => setActiveCodeTab('flutter')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${activeCodeTab === 'flutter' ? 'bg-[#D4AF37] text-[#0A0B0E]' : 'bg-[#0d111a] text-gray-300'}`}
                  >
                    Flutter main.dart
                  </button>
                  <button
                    onClick={() => setActiveCodeTab('workflow')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${activeCodeTab === 'workflow' ? 'bg-[#D4AF37] text-[#0A0B0E]' : 'bg-[#0d111a] text-gray-300'}`}
                  >
                    GitHub Actions
                  </button>
                </div>

                <div className={`grid gap-4 ${activeCodeTab === 'all' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'}`}>
                  {activeCodeTab === 'all' && (
                    <div className="lg:col-span-4 bg-[#0A0B0E] border border-gray-800 rounded-xl p-2.5 max-h-96 overflow-y-auto space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-gray-400 font-bold px-2 py-1">
                        Repository Files ({githubFiles.length})
                      </div>
                      {githubFiles.map((f) => {
                        const isSel = selectedGithubFile === f.path;
                        return (
                          <button
                            key={f.path}
                            onClick={() => setSelectedGithubFile(f.path)}
                            className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isSel
                                ? 'bg-[#D4AF37]/20 text-[#F3E5AB] border border-[#D4AF37]/40 font-bold'
                                : 'text-gray-300 hover:bg-[#1E222D]'
                            }`}
                          >
                            <span className="truncate font-mono text-[11px]">{f.path}</span>
                            <span className="text-[10px] text-gray-500 shrink-0">
                              {f.size > 1024 ? `${(f.size / 1024).toFixed(1)} KB` : `${f.size} B`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className={`${activeCodeTab === 'all' ? 'lg:col-span-8' : ''} flex flex-col bg-[#0A0B0E] border border-gray-800 rounded-xl overflow-hidden`}>
                    <div className="px-3 py-2 bg-[#111520] border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-mono text-[#F3E5AB] truncate">{displayedName}</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleCopyCode}
                          className="px-2.5 py-1 rounded-lg bg-[#1E222D] hover:bg-[#2A2E39] text-gray-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          {copiedFile ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedFile ? 'Copied' : 'Copy File'}
                        </button>
                        <button
                          onClick={handleDownloadSingleFile}
                          className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-[#0A0B0E] font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" /> Save File
                        </button>
                      </div>
                    </div>
                    <pre className="p-4 overflow-auto text-xs font-mono text-gray-300 h-80 sm:h-96">
                      {displayedCode}
                    </pre>
                  </div>
                </div>
              </div>
            );
          })()}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (9:16 Android friendly) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#131722] border-t border-[#2A2E39] flex items-center justify-between px-1 py-1.5">
        {[
          { id: 'dashboard', label: 'Home', icon: BarChart2 },
          { id: 'chart', label: 'Chart', icon: TrendingUp },
          { id: 'ai_center', label: 'Signals', icon: Zap },
          { id: 'positions', label: `Trades(${openPositions.length})`, icon: Layers },
          { id: 'history', label: 'History', icon: Clock },
          { id: 'settings', label: 'Setup', icon: Sliders },
          { id: 'code', label: 'GitHub', icon: FolderGit2 },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as any)}
              className={`flex-1 flex flex-col items-center gap-0.5 px-1 py-1 rounded-xl text-[9.5px] font-bold cursor-pointer ${
                isActive ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
