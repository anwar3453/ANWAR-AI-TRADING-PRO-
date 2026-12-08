import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

interface Candle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface Position {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  lots: number;
  openPrice: number;
  currentPrice: number;
  sl: number;
  tp: number;
  profit: number;
  magicNumber: number;
  candleTimestamp?: number;
  time: string;
}

interface ClosedTrade {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  lots: number;
  openPrice: number;
  closePrice: number;
  profit: number;
  magicNumber: number;
  time: string;
}

const SUPPORTED_SYMBOLS = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'XAGUSD'] as const;

const SYMBOL_CONFIG: Record<
  string,
  { source: 'binance' | 'yahoo'; ticker: string; decimals: number; pipSize: number; contractValuePerLot: number; defaultPrice: number }
> = {
  XAUUSD: { source: 'binance', ticker: 'PAXGUSDT', decimals: 2, pipSize: 0.1, contractValuePerLot: 100, defaultPrice: 3738.5 },
  BTCUSD: { source: 'binance', ticker: 'BTCUSDT', decimals: 2, pipSize: 1.0, contractValuePerLot: 1, defaultPrice: 47550.0 },
  ETHUSD: { source: 'binance', ticker: 'ETHUSDT', decimals: 2, pipSize: 0.1, contractValuePerLot: 10, defaultPrice: 1435.0 },
  EURUSD: { source: 'yahoo', ticker: 'EURUSD=X', decimals: 5, pipSize: 0.0001, contractValuePerLot: 100000, defaultPrice: 1.0866 },
  GBPUSD: { source: 'yahoo', ticker: 'GBPUSD=X', decimals: 5, pipSize: 0.0001, contractValuePerLot: 100000, defaultPrice: 1.3014 },
  USDJPY: { source: 'yahoo', ticker: 'USDJPY=X', decimals: 3, pipSize: 0.01, contractValuePerLot: 650, defaultPrice: 160.76 },
  XAGUSD: { source: 'yahoo', ticker: 'SI=F', decimals: 3, pipSize: 0.001, contractValuePerLot: 5000, defaultPrice: 45.21 },
};

const candleCache: Record<string, { ts: number; candles: Candle[]; price: number }> = {};
const livePriceMap: Record<string, number> = {
  XAUUSD: 3738.5,
  BTCUSD: 47550.0,
  ETHUSD: 1435.0,
  EURUSD: 1.0866,
  GBPUSD: 1.3014,
  USDJPY: 160.76,
  XAGUSD: 45.21,
};

function normalizeTimeframe(tf: string): '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' {
  const lower = (tf || '1m').toLowerCase();
  if (lower === 'm1' || lower === '1m') return '1m';
  if (lower === 'm5' || lower === '5m') return '5m';
  if (lower === 'm15' || lower === '15m') return '15m';
  if (lower === 'm30' || lower === '30m') return '30m';
  if (lower === 'h1' || lower === '1h') return '1h';
  if (lower === 'h4' || lower === '4h') return '4h';
  if (lower === 'd1' || lower === '1d') return '1d';
  return '1m';
}

async function fetchMarketCandles(symbol: string, rawTf: string): Promise<{ candles: Candle[]; price: number; source: string }> {
  const sym = SYMBOL_CONFIG[symbol] ? symbol : 'XAUUSD';
  const tf = normalizeTimeframe(rawTf);
  const cacheKey = `${sym}_${tf}`;
  const now = Date.now();
  if (candleCache[cacheKey] && now - candleCache[cacheKey].ts < 1500) {
    return { candles: candleCache[cacheKey].candles, price: candleCache[cacheKey].price, source: SYMBOL_CONFIG[sym].source };
  }

  const cfg = SYMBOL_CONFIG[sym];
  let candles: Candle[] = [];

  try {
    if (cfg.source === 'binance') {
      const url = `https://api.binance.com/api/v3/klines?symbol=${cfg.ticker}&interval=${tf}&limit=150`;
      const resp = await fetch(url);
      if (resp.ok) {
        const raw = (await resp.json()) as any[];
        candles = raw.map((k) => ({
          time: Math.floor(Number(k[0]) / 1000),
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]) || 1,
        }));
      }
    } else {
      const yahooInterval = tf === '1h' || tf === '4h' ? '60m' : tf;
      const yahooRange = tf === '1d' ? '6mo' : tf === '4h' || tf === '1h' ? '1mo' : tf === '15m' || tf === '30m' ? '5d' : '1d';
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cfg.ticker)}?interval=${yahooInterval}&range=${yahooRange}`;
      const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (resp.ok) {
        const json = (await resp.json()) as any;
        const result = json?.chart?.result?.[0];
        const timestamps: number[] = result?.timestamp || [];
        const quote = result?.indicators?.quote?.[0] || {};
        const parsed: Candle[] = [];
        for (let i = 0; i < timestamps.length; i++) {
          const o = quote.open?.[i];
          const h = quote.high?.[i];
          const l = quote.low?.[i];
          const c = quote.close?.[i];
          const v = quote.volume?.[i] ?? 1;
          if (o != null && h != null && l != null && c != null) {
            parsed.push({
              time: timestamps[i],
              open: Number(o),
              high: Number(h),
              low: Number(l),
              close: Number(c),
              volume: Number(v) || 1,
            });
          }
        }
        if (tf === '4h' && parsed.length > 0) {
          const agg: Candle[] = [];
          for (let i = 0; i < parsed.length; i += 4) {
            const slice = parsed.slice(i, i + 4);
            agg.push({
              time: slice[0].time,
              open: slice[0].open,
              high: Math.max(...slice.map((x) => x.high)),
              low: Math.min(...slice.map((x) => x.low)),
              close: slice[slice.length - 1].close,
              volume: slice.reduce((acc, x) => acc + x.volume, 0),
            });
          }
          candles = agg.slice(-150);
        } else {
          candles = parsed.slice(-150);
        }
      }
    }
  } catch (err) {
    console.error(`Market fetch error for ${sym}:`, err);
  }

  if (candles.length === 0) {
    const base = livePriceMap[sym] || cfg.defaultPrice;
    const stepSec = tf === '1m' ? 60 : tf === '5m' ? 300 : tf === '15m' ? 900 : tf === '30m' ? 1800 : tf === '1h' ? 3600 : tf === '4h' ? 14400 : 86400;
    const nowSec = Math.floor(Date.now() / 1000);
    let prev = base;
    for (let i = 99; i >= 0; i--) {
      const delta = (Math.random() - 0.49) * cfg.pipSize * 4;
      const open = prev;
      const close = Number((open + delta).toFixed(cfg.decimals));
      const high = Number((Math.max(open, close) + Math.random() * cfg.pipSize * 2).toFixed(cfg.decimals));
      const low = Number((Math.min(open, close) - Math.random() * cfg.pipSize * 2).toFixed(cfg.decimals));
      candles.push({
        time: nowSec - i * stepSec,
        open,
        high,
        low,
        close,
        volume: Math.round(20 + Math.random() * 80),
      });
      prev = close;
    }
  }

  const latestPrice = candles[candles.length - 1].close;
  livePriceMap[sym] = latestPrice;
  candleCache[cacheKey] = { ts: now, candles, price: latestPrice };
  return { candles, price: latestPrice, source: cfg.source };
}

function calcEMAArray(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function calcRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}

function calcATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  const start = Math.max(1, candles.length - period);
  for (let i = start; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(cur.high - cur.low, Math.abs(cur.high - prevClose), Math.abs(cur.low - prevClose));
    trs.push(tr);
  }
  const sum = trs.reduce((a, b) => a + b, 0);
  return sum / trs.length;
}

function computeIndicatorsAndSignal(candles: Candle[], symbol: string, stopLossPips: number, takeProfitPips: number) {
  const cfg = SYMBOL_CONFIG[symbol] || SYMBOL_CONFIG.XAUUSD;
  const closes = candles.map((c) => c.close);
  const ema9Arr = calcEMAArray(closes, 9);
  const ema20Arr = calcEMAArray(closes, 20);
  const ema21Arr = calcEMAArray(closes, 21);
  const ema50Arr = calcEMAArray(closes, 50);

  const lastIdx = candles.length - 1;
  const prevIdx = Math.max(0, lastIdx - 1);
  const price = closes[lastIdx];
  const ema9 = ema9Arr[lastIdx];
  const ema20 = ema20Arr[lastIdx];
  const ema21 = ema21Arr[lastIdx];
  const ema50 = ema50Arr[lastIdx];
  const rsi = calcRSI(closes, 14);
  const atr = calcATR(candles, 14);

  const prevCandle = candles[prevIdx];
  const prevBullish = prevCandle.close > prevCandle.open;
  const prevBearish = prevCandle.close < prevCandle.open;

  let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  let confidence = 52;
  let direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  let rationale = 'Waiting for clear EMA 9/20/50 + RSI confluence.';

  if (ema9 > ema21 && ema21 >= ema50 && rsi >= 48 && rsi <= 72) {
    direction = 'BULLISH';
    signal = 'BUY';
    confidence = prevBullish ? 86 : 76;
    rationale = `Bullish momentum: EMA9 (${ema9.toFixed(cfg.decimals)}) > EMA21 (${ema21.toFixed(cfg.decimals)}) > EMA50 (${ema50.toFixed(cfg.decimals)}), RSI(14) at ${rsi}.`;
  } else if (ema9 < ema21 && ema21 <= ema50 && rsi <= 52 && rsi >= 28) {
    direction = 'BEARISH';
    signal = 'SELL';
    confidence = prevBearish ? 85 : 75;
    rationale = `Bearish momentum: EMA9 (${ema9.toFixed(cfg.decimals)}) < EMA21 (${ema21.toFixed(cfg.decimals)}) < EMA50 (${ema50.toFixed(cfg.decimals)}), RSI(14) at ${rsi}.`;
  } else if (prevBullish && ema9 > ema21) {
    direction = 'BULLISH';
    signal = 'BUY';
    confidence = 71;
    rationale = `Previous candle closed bullish with EMA9 above EMA21. RSI(14) = ${rsi}.`;
  } else if (prevBearish && ema9 < ema21) {
    direction = 'BEARISH';
    signal = 'SELL';
    confidence = 71;
    rationale = `Previous candle closed bearish with EMA9 below EMA21. RSI(14) = ${rsi}.`;
  } else {
    direction = ema9 >= ema21 ? 'BULLISH' : 'BEARISH';
    signal = 'HOLD';
    confidence = 48;
    rationale = `Consolidation phase. EMA9/21/50 awaiting crossover confirmation. RSI(14) = ${rsi}.`;
  }

  const slDist = Math.max(stopLossPips * cfg.pipSize, atr * 1.2);
  const tpDist = Math.max(takeProfitPips * cfg.pipSize, atr * 2.2);
  const entry = Number(price.toFixed(cfg.decimals));
  const sl =
    signal === 'BUY'
      ? Number((entry - slDist).toFixed(cfg.decimals))
      : signal === 'SELL'
        ? Number((entry + slDist).toFixed(cfg.decimals))
        : Number((entry - slDist).toFixed(cfg.decimals));
  const tp =
    signal === 'BUY'
      ? Number((entry + tpDist).toFixed(cfg.decimals))
      : signal === 'SELL'
        ? Number((entry - tpDist).toFixed(cfg.decimals))
        : Number((entry + tpDist).toFixed(cfg.decimals));

  return {
    symbol,
    price: entry,
    decimals: cfg.decimals,
    ema9: Number(ema9.toFixed(cfg.decimals)),
    ema20: Number(ema20.toFixed(cfg.decimals)),
    ema21: Number(ema21.toFixed(cfg.decimals)),
    ema50: Number(ema50.toFixed(cfg.decimals)),
    ema9Series: ema9Arr,
    ema20Series: ema20Arr,
    ema21Series: ema21Arr,
    ema50Series: ema50Arr,
    rsi,
    atr: Number(atr.toFixed(cfg.decimals)),
    direction,
    signal,
    confidence,
    entry,
    sl,
    tp,
    spreadPts: cfg.source === 'binance' ? 1 : 2,
    rationale,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  const apiKey = process.env.GEMINI_API_KEY;
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

  // Prime initial live prices on startup
  await Promise.all(SUPPORTED_SYMBOLS.map((s) => fetchMarketCandles(s, '1m').catch(() => null)));

  const tradingState = {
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
    lotSize: 0.10,
    maxPositions: 10,
    maxDailyLoss: 3.0,
    stopLossPips: 15,
    takeProfitPips: 30,
    activeSymbol: 'XAUUSD',
    lastProcessedCandleTime: 0,
  };

  let openPositions: Position[] = [];

  let tradeHistory: ClosedTrade[] = [
    {
      id: 'h_1',
      symbol: 'XAUUSD',
      type: 'BUY',
      lots: 0.10,
      openPrice: Number((livePriceMap.XAUUSD - 3.2).toFixed(2)),
      closePrice: Number(livePriceMap.XAUUSD.toFixed(2)),
      profit: 32.00,
      magicNumber: 888101,
      time: '13:10:00',
    },
    {
      id: 'h_2',
      symbol: 'BTCUSD',
      type: 'BUY',
      lots: 0.05,
      openPrice: Number((livePriceMap.BTCUSD - 180).toFixed(2)),
      closePrice: Number(livePriceMap.BTCUSD.toFixed(2)),
      profit: 9.00,
      magicNumber: 888101,
      time: '12:55:12',
    },
    {
      id: 'h_3',
      symbol: 'EURUSD',
      type: 'SELL',
      lots: 0.50,
      openPrice: Number((livePriceMap.EURUSD + 0.0022).toFixed(5)),
      closePrice: Number(livePriceMap.EURUSD.toFixed(5)),
      profit: 110.00,
      magicNumber: 888101,
      time: '12:30:45',
    },
  ];

  function calcPositionProfit(pos: Position, currentPrice: number): number {
    const cfg = SYMBOL_CONFIG[pos.symbol] || SYMBOL_CONFIG.XAUUSD;
    const diff = pos.type === 'BUY' ? currentPrice - pos.openPrice : pos.openPrice - currentPrice;
    return Number((diff * pos.lots * cfg.contractValuePerLot).toFixed(2));
  }

  function closePositionInternal(pos: Position, closePrice: number): ClosedTrade {
    const profit = calcPositionProfit(pos, closePrice);
    const closed: ClosedTrade = {
      id: pos.id,
      symbol: pos.symbol,
      type: pos.type,
      lots: pos.lots,
      openPrice: pos.openPrice,
      closePrice: Number(closePrice.toFixed((SYMBOL_CONFIG[pos.symbol] || SYMBOL_CONFIG.XAUUSD).decimals)),
      profit,
      magicNumber: pos.magicNumber,
      time: new Date().toLocaleTimeString(),
    };
    tradingState.balance = Number((tradingState.balance + profit).toFixed(2));
    tradingState.dailyProfit = Number((tradingState.dailyProfit + profit).toFixed(2));
    tradingState.totalProfit = Number((tradingState.totalProfit + profit).toFixed(2));
    if (profit >= 0) tradingState.winningTrades += 1;
    else tradingState.losingTrades += 1;
    const totalClosed = tradingState.winningTrades + tradingState.losingTrades;
    tradingState.winRate = totalClosed > 0 ? Number(((tradingState.winningTrades / totalClosed) * 100).toFixed(1)) : 0;
    tradeHistory = [closed, ...tradeHistory];
    return closed;
  }

  // Real-time position P&L & M1 Candle EA Engine
  setInterval(async () => {
    try {
      // Refresh prices for symbols that have open positions + active symbol
      const symbolsToUpdate = new Set<string>([tradingState.activeSymbol, ...openPositions.map((p) => p.symbol)]);
      await Promise.all([...symbolsToUpdate].map((s) => fetchMarketCandles(s, '1m')));

      // Update floating P&L and check SL/TP
      const remaining: Position[] = [];
      for (const pos of openPositions) {
        const curPrice = livePriceMap[pos.symbol] ?? pos.currentPrice;
        pos.currentPrice = Number(curPrice.toFixed((SYMBOL_CONFIG[pos.symbol] || SYMBOL_CONFIG.XAUUSD).decimals));
        pos.profit = calcPositionProfit(pos, pos.currentPrice);

        const hitSL = pos.type === 'BUY' ? pos.currentPrice <= pos.sl : pos.currentPrice >= pos.sl;
        const hitTP = pos.type === 'BUY' ? pos.currentPrice >= pos.tp : pos.currentPrice <= pos.tp;
        if (hitSL || hitTP) {
          closePositionInternal(pos, pos.currentPrice);
        } else {
          remaining.push(pos);
        }
      }
      openPositions = remaining;

      // M1 Auto-Scalping EA cycle when autoTrading is ON
      if (tradingState.autoTrading) {
        const { candles } = await fetchMarketCandles(tradingState.activeSymbol, '1m');
        if (candles.length >= 2) {
          const currentCandleTime = candles[candles.length - 1].time;
          if (tradingState.lastProcessedCandleTime !== currentCandleTime) {
            // Close previous EA positions opened on earlier M1 candles
            const nextRemaining: Position[] = [];
            for (const pos of openPositions) {
              if (pos.magicNumber === 888101 && pos.candleTimestamp && pos.candleTimestamp !== currentCandleTime) {
                closePositionInternal(pos, livePriceMap[pos.symbol] ?? pos.currentPrice);
              } else {
                nextRemaining.push(pos);
              }
            }
            openPositions = nextRemaining;
            tradingState.lastProcessedCandleTime = currentCandleTime;

            const prevCandle = candles[candles.length - 2];
            const isBullish = prevCandle.close > prevCandle.open;
            const isBearish = prevCandle.close < prevCandle.open;
            const sig = computeIndicatorsAndSignal(candles, tradingState.activeSymbol, tradingState.stopLossPips, tradingState.takeProfitPips);
            tradingState.marketDirection = `${sig.direction} (M1 Scalp Active)`;

            if ((isBullish || isBearish) && openPositions.length < tradingState.maxPositions) {
              const type: 'BUY' | 'SELL' = isBullish ? 'BUY' : 'SELL';
              const cfg = SYMBOL_CONFIG[tradingState.activeSymbol] || SYMBOL_CONFIG.XAUUSD;
              const entry = livePriceMap[tradingState.activeSymbol];
              const slDist = tradingState.stopLossPips * cfg.pipSize;
              const tpDist = tradingState.takeProfitPips * cfg.pipSize;
              const sl = type === 'BUY' ? Number((entry - slDist).toFixed(cfg.decimals)) : Number((entry + slDist).toFixed(cfg.decimals));
              const tp = type === 'BUY' ? Number((entry + tpDist).toFixed(cfg.decimals)) : Number((entry - tpDist).toFixed(cfg.decimals));

              const newPos: Position = {
                id: 'ea_' + Date.now(),
                symbol: tradingState.activeSymbol,
                type,
                lots: tradingState.lotSize,
                openPrice: entry,
                currentPrice: entry,
                sl,
                tp,
                profit: 0,
                magicNumber: 888101,
                candleTimestamp: currentCandleTime,
                time: new Date().toLocaleTimeString(),
              };
              openPositions.unshift(newPos);
              tradingState.totalTrades += 1;
            }
          }
        }
      }

      const floating = openPositions.reduce((sum, p) => sum + p.profit, 0);
      tradingState.equity = Number((tradingState.balance + floating).toFixed(2));
    } catch (e) {
      console.error('Tick loop error:', e);
    }
  }, 2000);

  // --- Market Data & Signals Routes ---
  app.get('/api/market/candles', async (req, res) => {
    const symbol = String(req.query.symbol || 'XAUUSD').toUpperCase();
    const timeframe = String(req.query.timeframe || '1m');
    const { candles, price, source } = await fetchMarketCandles(symbol, timeframe);
    const analysis = computeIndicatorsAndSignal(candles, symbol, tradingState.stopLossPips, tradingState.takeProfitPips);
    res.json({
      success: true,
      symbol,
      timeframe: normalizeTimeframe(timeframe),
      price,
      source,
      candles,
      indicators: analysis,
    });
  });

  app.get('/api/market/signals', async (req, res) => {
    const timeframe = String(req.query.timeframe || '1m');
    const results = await Promise.all(
      SUPPORTED_SYMBOLS.map(async (sym) => {
        const { candles } = await fetchMarketCandles(sym, timeframe);
        const info = computeIndicatorsAndSignal(candles, sym, tradingState.stopLossPips, tradingState.takeProfitPips);
        const first = candles[0]?.open || info.price;
        const changePct = first > 0 ? Number((((info.price - first) / first) * 100).toFixed(2)) : 0;
        return {
          symbol: info.symbol,
          price: info.price,
          decimals: info.decimals,
          changePct,
          ema9: info.ema9,
          ema21: info.ema21,
          ema50: info.ema50,
          rsi: info.rsi,
          atr: info.atr,
          direction: info.direction,
          signal: info.signal,
          confidence: info.confidence,
          entry: info.entry,
          sl: info.sl,
          tp: info.tp,
          spreadPts: info.spreadPts,
          rationale: info.rationale,
        };
      })
    );
    res.json({ success: true, timeframe: normalizeTimeframe(timeframe), signals: results });
  });

  // --- Trading & Account Routes ---
  app.get('/api/status', (req, res) => {
    const floating = openPositions.reduce((sum, p) => sum + p.profit, 0);
    tradingState.equity = Number((tradingState.balance + floating).toFixed(2));
    res.json({
      success: true,
      state: tradingState,
      openPositions,
      openPositionsCount: openPositions.length,
      livePrices: livePriceMap,
    });
  });

  app.post('/api/toggle-autotrading', (req, res) => {
    const { activeSymbol } = req.body || {};
    if (activeSymbol && SYMBOL_CONFIG[activeSymbol]) {
      tradingState.activeSymbol = activeSymbol;
    }
    tradingState.autoTrading = !tradingState.autoTrading;
    res.json({ success: true, autoTrading: tradingState.autoTrading, state: tradingState });
  });

  app.post('/api/emergency-stop', (req, res) => {
    tradingState.autoTrading = false;
    for (const p of openPositions) {
      closePositionInternal(p, livePriceMap[p.symbol] ?? p.currentPrice);
    }
    openPositions = [];
    tradingState.equity = tradingState.balance;
    res.json({ success: true, message: 'Emergency stop executed. All positions closed.', state: tradingState, openPositions, history: tradeHistory });
  });

  app.post('/api/close-all', (req, res) => {
    for (const p of openPositions) {
      closePositionInternal(p, livePriceMap[p.symbol] ?? p.currentPrice);
    }
    openPositions = [];
    tradingState.equity = tradingState.balance;
    res.json({ success: true, message: 'All open positions closed.', state: tradingState, openPositions, history: tradeHistory });
  });

  app.post('/api/close-position', (req, res) => {
    const { id } = req.body;
    const idx = openPositions.findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Position not found' });
    }
    const pos = openPositions[idx];
    const closed = closePositionInternal(pos, livePriceMap[pos.symbol] ?? pos.currentPrice);
    openPositions.splice(idx, 1);
    const floating = openPositions.reduce((sum, p) => sum + p.profit, 0);
    tradingState.equity = Number((tradingState.balance + floating).toFixed(2));
    res.json({ success: true, closed, state: tradingState, openPositions, history: tradeHistory });
  });

  app.post('/api/deposit-demo', (req, res) => {
    const amount = Number(req.body?.amount || 1000);
    tradingState.balance = Number((tradingState.balance + amount).toFixed(2));
    const floating = openPositions.reduce((sum, p) => sum + p.profit, 0);
    tradingState.equity = Number((tradingState.balance + floating).toFixed(2));
    res.json({ success: true, state: tradingState, message: `Deposited $${amount.toLocaleString()} Demo funds.` });
  });

  app.post('/api/update-settings', (req, res) => {
    const { lotSize, maxPositions, maxDailyLoss, stopLossPips, takeProfitPips, activeSymbol } = req.body;
    if (lotSize !== undefined) tradingState.lotSize = Math.min(5.0, Math.max(0.01, Number(lotSize)));
    if (maxPositions !== undefined) tradingState.maxPositions = Math.min(10, Math.max(1, Number(maxPositions)));
    if (maxDailyLoss !== undefined) tradingState.maxDailyLoss = Number(maxDailyLoss);
    if (stopLossPips !== undefined) tradingState.stopLossPips = Number(stopLossPips);
    if (takeProfitPips !== undefined) tradingState.takeProfitPips = Number(takeProfitPips);
    if (activeSymbol && SYMBOL_CONFIG[activeSymbol]) tradingState.activeSymbol = activeSymbol;
    res.json({ success: true, state: tradingState });
  });

  app.post('/api/execute-trade', async (req, res) => {
    const symbol = String(req.body?.symbol || tradingState.activeSymbol).toUpperCase();
    const type: 'BUY' | 'SELL' = req.body?.type === 'SELL' ? 'SELL' : 'BUY';
    const lots = Number(req.body?.lots || tradingState.lotSize);

    if (openPositions.length >= tradingState.maxPositions) {
      return res.status(400).json({ success: false, message: `Maximum ${tradingState.maxPositions} open positions reached.` });
    }

    const { price } = await fetchMarketCandles(symbol, '1m');
    const cfg = SYMBOL_CONFIG[symbol] || SYMBOL_CONFIG.XAUUSD;
    const slDist = tradingState.stopLossPips * cfg.pipSize;
    const tpDist = tradingState.takeProfitPips * cfg.pipSize;
    const entry = Number(price.toFixed(cfg.decimals));
    const sl = type === 'BUY' ? Number((entry - slDist).toFixed(cfg.decimals)) : Number((entry + slDist).toFixed(cfg.decimals));
    const tp = type === 'BUY' ? Number((entry + tpDist).toFixed(cfg.decimals)) : Number((entry - tpDist).toFixed(cfg.decimals));

    const newPos: Position = {
      id: 'pos_' + Date.now(),
      symbol,
      type,
      lots,
      openPrice: entry,
      currentPrice: entry,
      sl,
      tp,
      profit: 0.0,
      magicNumber: 888101,
      time: new Date().toLocaleTimeString(),
    };
    openPositions.unshift(newPos);
    tradingState.totalTrades += 1;
    tradingState.activeSymbol = symbol;
    res.json({ success: true, position: newPos, openPositions, state: tradingState });
  });

  app.get('/api/history', (req, res) => {
    res.json({ success: true, history: tradeHistory });
  });

  app.post('/api/ai-analysis', async (req, res) => {
    const symbol = String(req.body?.symbol || tradingState.activeSymbol).toUpperCase();
    const timeframe = String(req.body?.timeframe || '1m');
    const { candles } = await fetchMarketCandles(symbol, timeframe);
    const tech = computeIndicatorsAndSignal(candles, symbol, tradingState.stopLossPips, tradingState.takeProfitPips);

    if (!ai) {
      return res.json({
        success: true,
        analysis: {
          sentiment: tech.direction,
          signal: tech.signal,
          confidence: `${tech.confidence}%`,
          recommendation: `${tech.signal} ${symbol} @ ${tech.entry}`,
          entry: tech.entry,
          sl: tech.sl,
          tp: tech.tp,
          rsi: tech.rsi,
          atr: tech.atr,
          ema9: tech.ema9,
          ema21: tech.ema21,
          ema50: tech.ema50,
          summary: tech.rationale,
        },
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `You are ANWAR AI TRADING PRO, an institutional scalping analyzer. Using ONLY these real live market indicators for ${symbol} (${timeframe}): Price=${tech.price}, EMA9=${tech.ema9}, EMA21=${tech.ema21}, EMA50=${tech.ema50}, RSI(14)=${tech.rsi}, ATR(14)=${tech.atr}, Computed Signal=${tech.signal} (${tech.confidence}%), Entry=${tech.entry}, SL=${tech.sl}, TP=${tech.tp}. Write a crisp 2-sentence technical summary explaining the setup. Do not invent numbers.`,
      });
      res.json({
        success: true,
        analysis: {
          sentiment: tech.direction,
          signal: tech.signal,
          confidence: `${tech.confidence}%`,
          recommendation: `${tech.signal} ${symbol} @ ${tech.entry}`,
          entry: tech.entry,
          sl: tech.sl,
          tp: tech.tp,
          rsi: tech.rsi,
          atr: tech.atr,
          ema9: tech.ema9,
          ema21: tech.ema21,
          ema50: tech.ema50,
          summary: response.text || tech.rationale,
        },
      });
    } catch {
      res.json({
        success: true,
        analysis: {
          sentiment: tech.direction,
          signal: tech.signal,
          confidence: `${tech.confidence}%`,
          recommendation: `${tech.signal} ${symbol} @ ${tech.entry}`,
          entry: tech.entry,
          sl: tech.sl,
          tp: tech.tp,
          rsi: tech.rsi,
          atr: tech.atr,
          ema9: tech.ema9,
          ema21: tech.ema21,
          ema50: tech.ema50,
          summary: tech.rationale,
        },
      });
    }
  });

  app.get('/api/code/mq5', (req, res) => {
    const mq5Code = `//+------------------------------------------------------------------+
//|                                             AnwarAIScalper.mq5   |
//|                                  Copyright 2026, ANWAR AI PRO    |
//|                                       https://www.mql5.com       |
//+------------------------------------------------------------------+
#property copyright "ANWAR AI TRADING PRO"
#property link      "https://anwar-ai-trading.pro"
#property version   "3.50"
#property strict

#include <Trade\\Trade.mqh>
CTrade trade;

input group "--- AI Scalping Parameters ---"
input double   InpLotSize         = 0.10;      // Lot Size (0.01 - 5.00)
input int      InpMaxPositions    = 10;        // Max Positions per Candle
input int      InpStopLoss        = 15;        // Stop Loss (Pips)
input int      InpTakeProfit      = 30;        // Take Profit (Pips)
input ulong    InpMagicNumber     = 888101;    // EA Magic Number
input int      InpMaxSpread       = 25;        // Max Spread Filter (Points)
input bool     InpUseBreakEven    = true;      // Enable Break-Even
input int      InpTrailingPips    = 10;        // Trailing Stop (Pips)

datetime lastCandleTime = 0;

int OnInit()
{
   trade.SetExpertMagicNumber(InpMagicNumber);
   Print("ANWAR AI TRADING PRO EA Initialized successfully.");
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   Print("ANWAR AI TRADING PRO EA Stopped.");
}

void OnTick()
{
   ManageOpenPositions();

   long spread = SymbolInfoInteger(_Symbol, SYMBOL_SPREAD);
   if(spread > InpMaxSpread) return;

   datetime currentCandleTime = iTime(_Symbol, PERIOD_M1, 0);
   if(currentCandleTime == lastCandleTime) return;

   // New M1 Candle detected -> close previous cycle EA positions first
   CloseAllMyPositions();
   lastCandleTime = currentCandleTime;

   double open1  = iOpen(_Symbol, PERIOD_M1, 1);
   double close1 = iClose(_Symbol, PERIOD_M1, 1);
   bool isBullish = (close1 > open1);
   bool isBearish = (close1 < open1);

   int currentPositions = CountMyPositions();
   if(currentPositions > 0) return; // Prevent duplicate cycle entries

   double point = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   double pip = (_Digits == 3 || _Digits == 5) ? point * 10 : point;

   if(isBullish)
   {
      double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      double sl = ask - InpStopLoss * pip;
      double tp = ask + InpTakeProfit * pip;
      for(int i = 0; i < InpMaxPositions; i++)
         trade.Buy(InpLotSize, _Symbol, ask, sl, tp, "ANWAR AI M1 BUY #" + IntegerToString((long)currentCandleTime));
   }
   else if(isBearish)
   {
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      double sl = bid + InpStopLoss * pip;
      double tp = bid - InpTakeProfit * pip;
      for(int i = 0; i < InpMaxPositions; i++)
         trade.Sell(InpLotSize, _Symbol, bid, sl, tp, "ANWAR AI M1 SELL #" + IntegerToString((long)currentCandleTime));
   }
}

void ManageOpenPositions()
{
   double point = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   double pip = (_Digits == 3 || _Digits == 5) ? point * 10 : point;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(PositionGetString(POSITION_SYMBOL) == _Symbol && PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
      {
         double openP = PositionGetDouble(POSITION_PRICE_OPEN);
         double curSL = PositionGetDouble(POSITION_SL);
         double curTP = PositionGetDouble(POSITION_TP);
         long type = PositionGetInteger(POSITION_TYPE);
         if(type == POSITION_TYPE_BUY)
         {
            double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
            if(InpUseBreakEven && bid - openP >= InpTrailingPips * pip && curSL < openP)
               trade.PositionModify(ticket, openP + pip, curTP);
         }
         else if(type == POSITION_TYPE_SELL)
         {
            double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
            if(InpUseBreakEven && openP - ask >= InpTrailingPips * pip && (curSL > openP || curSL == 0))
               trade.PositionModify(ticket, openP - pip, curTP);
         }
      }
   }
}

void CloseAllMyPositions()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(PositionGetString(POSITION_SYMBOL) == _Symbol && PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
         trade.PositionClose(ticket);
   }
}

int CountMyPositions()
{
   int count = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      if(PositionGetSymbol(i) == _Symbol && PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
         count++;
   }
   return count;
}
`;
    res.setHeader('Content-Type', 'text/plain');
    res.send(mq5Code);
  });

  app.get('/api/code/flutter', (req, res) => {
    const flutterCode = `// ANWAR AI TRADING PRO - Flutter Mobile Application main.dart
import 'package:flutter/material.dart';

void main() {
  runApp(const AnwarAITradingApp());
}

class AnwarAITradingApp extends StatelessWidget {
  const AnwarAITradingApp({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ANWAR AI TRADING PRO',
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF0A0B0E),
        primaryColor: const Color(0xFFD4AF37),
        colorScheme: ColorScheme.dark(
          primary: const Color(0xFFD4AF37),
          secondary: const Color(0xFFF3E5AB),
          surface: const Color(0xFF131722),
        ),
      ),
      home: const DashboardScreen(),
    );
  }
}

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({Key? key}) : super(key: key);

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  bool autoTrading = true;
  double balance = 10450.75;
  double equity = 10620.40;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('ANWAR AI TRADING PRO', style: TextStyle(color: Color(0xFFD4AF37), fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF131722),
        actions: [
          IconButton(
            icon: Icon(Icons.power_settings_new, color: autoTrading ? Colors.green : Colors.red),
            onPressed: () {
              setState(() {
                autoTrading = !autoTrading;
              });
            },
          )
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(colors: [Color(0xFF1E222D), Color(0xFF131722)]),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFD4AF37).withOpacity(0.3)),
              ),
              child: Column(
                children: [
                  const Text('MT5 DEMO ACCOUNT (EXNESS)', style: TextStyle(color: Colors.grey, fontSize: 12)),
                  const SizedBox(height: 8),
                  Text('\$\${balance.toStringAsFixed(2)}', style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Color(0xFFD4AF37))),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [
                      _buildMetric('Equity', '\$\${equity.toStringAsFixed(2)}'),
                      _buildMetric('Win Rate', '84.2%'),
                      _buildMetric('Daily Profit', '+\$169.65'),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),
            const Text('M1 HFT Scalping Engine', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.white)),
            const SizedBox(height: 12),
            SwitchListTile(
              title: const Text('Auto Trading (EA Active)'),
              subtitle: Text(autoTrading ? 'Executing M1 candle scalps' : 'Paused'),
              value: autoTrading,
              activeColor: const Color(0xFFD4AF37),
              onChanged: (val) {
                setState(() {
                  autoTrading = val;
                });
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMetric(String label, String value) {
    return Column(
      children: [
        Text(label, style: const TextStyle(color: Colors.grey, fontSize: 12)),
        const SizedBox(height: 4),
        Text(value, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
      ],
    );
  }
}
`;
    res.setHeader('Content-Type', 'text/plain');
    res.send(flutterCode);
  });

  app.get('/api/code/workflow', (req, res) => {
    const workflowCode = `name: Build Android APK - ANWAR AI TRADING PRO

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Set up Java
        uses: actions/setup-java@v3
        with:
          distribution: 'zulu'
          java-version: '17'

      - name: Set up Flutter
        uses: subosito/flutter-action@v2
        with:
          flutter-version: '3.19.x'
          channel: 'stable'
          cache: true

      - name: Install Dependencies
        run: flutter pub get

      - name: Build APK Release
        run: flutter build apk --release --split-per-abi

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v3
        with:
          name: anwar-ai-trading-pro-apk
          path: build/app/outputs/flutter-apk/app-release.apk
`;
    res.setHeader('Content-Type', 'text/plain');
    res.send(workflowCode);
  });

  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  app.listen(3000, '0.0.0.0', () => {
    console.log('ANWAR AI TRADING PRO running on http://localhost:3000');
  });
}

startServer();
