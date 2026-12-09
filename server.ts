import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

dotenv.config();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; content: Buffer | string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/^\/+/, ''), 'utf8');
    const rawBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content, 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, compressedBuf);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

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

function calcMACD(closes: number[]) {
  if (closes.length < 30) {
    return { macd: 0, signal: 0, hist: 0, prevHist: 0 };
  }
  const ema12 = calcEMAArray(closes, 12);
  const ema26 = calcEMAArray(closes, 26);
  const macdLine = closes.map((_, i) => ema12[i] - ema26[i]);
  const signalLine = calcEMAArray(macdLine, 9);
  const last = closes.length - 1;
  const prev = Math.max(0, last - 1);
  return {
    macd: macdLine[last],
    signal: signalLine[last],
    hist: macdLine[last] - signalLine[last],
    prevHist: macdLine[prev] - signalLine[prev],
  };
}

function computeAutoSlTp(
  entry: number,
  side: 'BUY' | 'SELL',
  ema50: number,
  atr: number,
  symbol: string,
  autoSlTp: boolean,
  stopLossPips: number,
  takeProfitPips: number
) {
  const cfg = SYMBOL_CONFIG[symbol] || SYMBOL_CONFIG.XAUUSD;
  if (!autoSlTp) {
    const slDist = Math.max(stopLossPips * cfg.pipSize, atr * 1.4);
    const tpDist = Math.max(takeProfitPips * cfg.pipSize, atr * 2.2);
    const sl = side === 'SELL' ? Number((entry + slDist).toFixed(cfg.decimals)) : Number((entry - slDist).toFixed(cfg.decimals));
    const tp = side === 'SELL' ? Number((entry - tpDist).toFixed(cfg.decimals)) : Number((entry + tpDist).toFixed(cfg.decimals));
    return { sl, tp, slDist, tpDist };
  }

  // Automatic SL strictly beyond EMA 50 (below EMA 50 for BUY, above EMA 50 for SELL)
  const ema50Buffer = Math.max(atr * 0.45, cfg.pipSize * 4);
  const minSlDist = Math.max(atr * 0.9, cfg.pipSize * 8);
  const maxSlDist = Math.max(atr * 4.5, cfg.pipSize * 65);

  let sl: number;
  if (side === 'BUY') {
    const belowEma50 = ema50 - ema50Buffer;
    const minValid = entry - maxSlDist;
    const maxValid = entry - minSlDist;
    sl = Number(Math.min(maxValid, Math.max(minValid, belowEma50)).toFixed(cfg.decimals));
  } else {
    const aboveEma50 = ema50 + ema50Buffer;
    const minValid = entry + minSlDist;
    const maxValid = entry + maxSlDist;
    sl = Number(Math.max(minValid, Math.min(maxValid, aboveEma50)).toFixed(cfg.decimals));
  }

  const slDist = Math.abs(entry - sl);
  // Automatic 1:2 Risk-to-Reward Take Profit
  const tpDist = slDist * 2.0;
  const tp =
    side === 'BUY'
      ? Number((entry + tpDist).toFixed(cfg.decimals))
      : Number((entry - tpDist).toFixed(cfg.decimals));
  return { sl, tp, slDist, tpDist };
}

function computeIndicatorsAndSignal(
  candles: Candle[],
  symbol: string,
  stopLossPips: number,
  takeProfitPips: number,
  minConfidence = 80,
  autoSlTp = true
) {
  const cfg = SYMBOL_CONFIG[symbol] || SYMBOL_CONFIG.XAUUSD;
  const closes = candles.map((c) => c.close);
  const ema9Arr = calcEMAArray(closes, 9);
  const ema20Arr = calcEMAArray(closes, 20);
  const ema21Arr = calcEMAArray(closes, 21);
  const ema50Arr = calcEMAArray(closes, 50);

  const lastIdx = candles.length - 1;
  const prevIdx = Math.max(0, lastIdx - 1);
  const prev2Idx = Math.max(0, lastIdx - 2);
  const price = closes[lastIdx];
  const ema9 = ema9Arr[lastIdx];
  const ema9Prev = ema9Arr[prevIdx];
  const ema20 = ema20Arr[lastIdx];
  const ema21 = ema21Arr[lastIdx];
  const ema21Prev = ema21Arr[prevIdx];
  const ema50 = ema50Arr[lastIdx];
  const rsi = calcRSI(closes, 14);
  const atr = calcATR(candles, 14);
  const macd = calcMACD(closes);

  const curCandle = candles[lastIdx];
  const prevCandle = candles[prevIdx];
  const prev2Candle = candles[prev2Idx];
  const prevRange = Math.max(1e-9, prevCandle.high - prevCandle.low);
  const prevBody = Math.abs(prevCandle.close - prevCandle.open);
  const prevBodyRatio = prevBody / prevRange;
  const prevBullish = prevCandle.close > prevCandle.open;
  const prevBearish = prevCandle.close < prevCandle.open;

  const recentVolSlice = candles.slice(-20);
  const avgVol =
    recentVolSlice.reduce((sum, c) => sum + (c.volume || 1), 0) / Math.max(1, recentVolSlice.length);
  const healthyVol = (prevCandle.volume || 1) >= avgVol * 0.8 || (curCandle.volume || 1) >= avgVol * 0.8;
  const minAtrThreshold = cfg.pipSize * 0.45;
  const hasVolatility = atr >= minAtrThreshold;

  // EMA 9 entry zone check (price pulling back to / touching / rejecting EMA 9)
  const ema9TouchZone = Math.max(atr * 1.15, cfg.pipSize * 6);
  const bullAtEma9 =
    (Math.abs(price - ema9) <= ema9TouchZone ||
      (curCandle.low <= ema9 + ema9TouchZone * 0.5 && price >= ema9 - ema9TouchZone * 0.35) ||
      (prevCandle.low <= ema9Prev + ema9TouchZone * 0.5 && curCandle.close >= ema9)) &&
    price >= ema21;
  const bearAtEma9 =
    (Math.abs(price - ema9) <= ema9TouchZone ||
      (curCandle.high >= ema9 - ema9TouchZone * 0.5 && price <= ema9 + ema9TouchZone * 0.35) ||
      (prevCandle.high >= ema9Prev - ema9TouchZone * 0.5 && curCandle.close <= ema9)) &&
    price <= ema21;

  // Score bullish confluence (0 - 100)
  let bullScore = 0;
  const bullTrendAligned = ema9 > ema21 && ema21 > ema50;
  const bullEmaRising = ema9 > ema9Prev && ema21 >= ema21Prev;
  const bullPriceAbove = price >= ema9 - ema9TouchZone * 0.35 && prevCandle.close >= ema21;
  const bullRsiSweet = rsi >= 47 && rsi <= 68;
  const bullMacd = macd.hist > 0 && macd.hist >= macd.prevHist * 0.85;
  const bullCandle =
    bullAtEma9 || (prevBullish && prevBodyRatio >= 0.35) || curCandle.close > prevCandle.high || prevCandle.close > prev2Candle.high;

  if (bullTrendAligned) bullScore += 25;
  if (bullEmaRising) bullScore += 10;
  if (bullPriceAbove) bullScore += 10;
  if (bullAtEma9) bullScore += 15;
  if (bullRsiSweet) bullScore += 15;
  if (bullMacd) bullScore += 15;
  if (bullCandle) bullScore += 5;
  if (healthyVol && hasVolatility) bullScore += 5;

  // Score bearish confluence (0 - 100)
  let bearScore = 0;
  const bearTrendAligned = ema9 < ema21 && ema21 < ema50;
  const bearEmaFalling = ema9 < ema9Prev && ema21 <= ema21Prev;
  const bearPriceBelow = price <= ema9 + ema9TouchZone * 0.35 && prevCandle.close <= ema21;
  const bearRsiSweet = rsi <= 53 && rsi >= 32;
  const bearMacd = macd.hist < 0 && macd.hist <= macd.prevHist * 0.85;
  const bearCandle =
    bearAtEma9 || (prevBearish && prevBodyRatio >= 0.35) || curCandle.close < prevCandle.low || prevCandle.close < prev2Candle.low;

  if (bearTrendAligned) bearScore += 25;
  if (bearEmaFalling) bearScore += 10;
  if (bearPriceBelow) bearScore += 10;
  if (bearAtEma9) bearScore += 15;
  if (bearRsiSweet) bearScore += 15;
  if (bearMacd) bearScore += 15;
  if (bearCandle) bearScore += 5;
  if (healthyVol && hasVolatility) bearScore += 5;

  let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
  let confidence = Math.max(bullScore, bearScore);
  let direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  let setupQuality: 'A+' | 'A' | 'WAIT' = 'WAIT';
  let rationale = `Waiting for EMA 9 entry + EMA 50 SL setup (score ${confidence}% < ${minConfidence}%).`;

  const bullValid =
    bullTrendAligned &&
    bullEmaRising &&
    bullAtEma9 &&
    bullRsiSweet &&
    bullMacd &&
    hasVolatility &&
    bullScore >= minConfidence;
  const bearValid =
    bearTrendAligned &&
    bearEmaFalling &&
    bearAtEma9 &&
    bearRsiSweet &&
    bearMacd &&
    hasVolatility &&
    bearScore >= minConfidence;

  if (bullValid && bullScore >= bearScore) {
    direction = 'BULLISH';
    signal = 'BUY';
    confidence = bullScore;
    setupQuality = bullScore >= 90 ? 'A+' : 'A';
    rationale = `A+ EMA 9 BUY (${bullScore}%): Price at EMA9 (${ema9.toFixed(cfg.decimals)}), EMA9>21>50 rising, MACD+, RSI=${rsi}. Auto SL placed below EMA50 (${ema50.toFixed(cfg.decimals)}).`;
  } else if (bearValid && bearScore > bullScore) {
    direction = 'BEARISH';
    signal = 'SELL';
    confidence = bearScore;
    setupQuality = bearScore >= 90 ? 'A+' : 'A';
    rationale = `A+ EMA 9 SELL (${bearScore}%): Price at EMA9 (${ema9.toFixed(cfg.decimals)}), EMA9<21<50 falling, MACD-, RSI=${rsi}. Auto SL placed above EMA50 (${ema50.toFixed(cfg.decimals)}).`;
  } else {
    direction = ema9 > ema21 && ema21 > ema50 ? 'BULLISH' : ema9 < ema21 && ema21 < ema50 ? 'BEARISH' : 'NEUTRAL';
    signal = 'HOLD';
    setupQuality = 'WAIT';
    const reasons: string[] = [];
    if (!bullTrendAligned && !bearTrendAligned) reasons.push('EMA 9/21/50 not aligned');
    else if ((bullTrendAligned && !bullAtEma9) || (bearTrendAligned && !bearAtEma9)) reasons.push('waiting for price pullback to EMA 9');
    if (rsi > 68) reasons.push(`RSI overbought (${rsi})`);
    else if (rsi < 32) reasons.push(`RSI oversold (${rsi})`);
    if (!hasVolatility) reasons.push('low ATR chop');
    if (reasons.length === 0) reasons.push(`confluence ${confidence}% < ${minConfidence}%`);
    rationale = `HOLD — Filtering (${reasons.join(', ')}). Waiting for clean EMA 9 entry.`;
  }

  const entry = Number(price.toFixed(cfg.decimals));
  const slTpSide: 'BUY' | 'SELL' = signal === 'SELL' ? 'SELL' : direction === 'BEARISH' ? 'SELL' : 'BUY';
  const { sl, tp } = computeAutoSlTp(entry, slTpSide, ema50, atr, symbol, autoSlTp, stopLossPips, takeProfitPips);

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
    macdHist: Number(macd.hist.toFixed(cfg.decimals + 2)),
    setupQuality,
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
    lastProcessedCandleTime: 0,
  };

  function computeAutoLot(symbol: string, confidence = 75, atr = 0, slDistOverride = 0): number {
    const cfg = SYMBOL_CONFIG[symbol] || SYMBOL_CONFIG.XAUUSD;
    const eq = Math.max(100, tradingState.equity || tradingState.balance);
    const riskFactor = Math.max(0.2, Math.min(5.0, tradingState.riskPercent || 1.0));
    const batchCount = Math.max(1, tradingState.positionsPerTrade || 1);
    const confMult = confidence >= 85 ? 1.25 : confidence >= 75 ? 1.1 : confidence >= 65 ? 1.0 : 0.75;
    const equityRatio = tradingState.balance > 0 ? eq / tradingState.balance : 1;
    const eqMult = equityRatio >= 1 ? Math.min(1.2, equityRatio) : Math.max(0.6, equityRatio);

    if (tradingState.autoManageAccount && slDistOverride > 0 && cfg.contractValuePerLot > 0) {
      // Risk-managed autonomous sizing: total batch SL risk stays bounded to riskPercent% of equity
      const totalRiskUsd = eq * (riskFactor / 100) * confMult * eqMult;
      const lossPerLot = slDistOverride * cfg.contractValuePerLot;
      const perPosLot = lossPerLot > 0 ? totalRiskUsd / batchCount / lossPerLot : 0.05;
      return Number(Math.min(5.0, Math.max(0.01, perPosLot)).toFixed(2));
    }

    const baseLot = (eq * (riskFactor / 100)) / 1000;
    const atrPips = cfg.pipSize > 0 ? atr / cfg.pipSize : 10;
    const volMult = atrPips > 40 ? 0.75 : atrPips > 20 ? 0.9 : 1.05;
    const batchDivisor = Math.max(1, Math.sqrt(batchCount / 4));
    const rawLot = (baseLot * confMult * volMult * eqMult) / batchDivisor;
    return Number(Math.min(5.0, Math.max(0.01, rawLot)).toFixed(2));
  }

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

      // Update floating P&L, apply Break-Even & Trailing Stop, and check SL/TP
      const remaining: Position[] = [];
      for (const pos of openPositions) {
        const cfg = SYMBOL_CONFIG[pos.symbol] || SYMBOL_CONFIG.XAUUSD;
        const curPrice = livePriceMap[pos.symbol] ?? pos.currentPrice;
        pos.currentPrice = Number(curPrice.toFixed(cfg.decimals));

        const tpDist = Math.abs(pos.tp - pos.openPrice);
        const gain = pos.type === 'BUY' ? pos.currentPrice - pos.openPrice : pos.openPrice - pos.currentPrice;

        // Break-Even Protection: lock in +0.5 pip profit once trade reaches 35% of TP
        if (tradingState.useBreakEven && tpDist > 0 && gain >= tpDist * 0.35) {
          const beLock = cfg.pipSize * 0.5;
          if (pos.type === 'BUY') {
            const beSL = Number((pos.openPrice + beLock).toFixed(cfg.decimals));
            if (pos.sl < beSL) pos.sl = beSL;
          } else {
            const beSL = Number((pos.openPrice - beLock).toFixed(cfg.decimals));
            if (pos.sl > beSL) pos.sl = beSL;
          }
        }

        // Trailing Stop: lock in growing profits once trade reaches 55% of TP
        if (tradingState.useTrailingStop && tpDist > 0 && gain >= tpDist * 0.55) {
          const trailOffset = Math.max(cfg.pipSize * 4, tpDist * 0.35);
          if (pos.type === 'BUY') {
            const trailSL = Number((pos.currentPrice - trailOffset).toFixed(cfg.decimals));
            if (trailSL > pos.sl) pos.sl = trailSL;
          } else {
            const trailSL = Number((pos.currentPrice + trailOffset).toFixed(cfg.decimals));
            if (trailSL < pos.sl) pos.sl = trailSL;
          }
        }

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

      // Dynamically adjust lot size when Auto Lot is enabled (aligned to EMA 50 SL distance)
      if (tradingState.autoLot) {
        const { candles: activeCandles } = await fetchMarketCandles(tradingState.activeSymbol, '1m');
        if (activeCandles.length >= 2) {
          const liveSig = computeIndicatorsAndSignal(
            activeCandles,
            tradingState.activeSymbol,
            tradingState.stopLossPips,
            tradingState.takeProfitPips,
            tradingState.minConfidence,
            tradingState.autoSlTp
          );
          const estSlDist = Math.abs(liveSig.entry - liveSig.sl);
          tradingState.lotSize = computeAutoLot(tradingState.activeSymbol, liveSig.confidence, liveSig.atr, estSlDist);
        } else {
          tradingState.lotSize = computeAutoLot(tradingState.activeSymbol, 75, 0, 0);
        }
      }

      // Autonomous Account Drawdown Guard
      const dailyLossPct =
        tradingState.dailyProfit < 0 && tradingState.balance > 0
          ? (Math.abs(tradingState.dailyProfit) / tradingState.balance) * 100
          : 0;
      const dailyGuardTriggered = tradingState.autoManageAccount && dailyLossPct >= tradingState.maxDailyLoss;

      // Selective High-Win-Rate EMA 9 Entry + EMA 50 SL Auto-Trading EA
      if (tradingState.autoTrading) {
        if (dailyGuardTriggered) {
          tradingState.marketDirection = `AUTO ACCOUNT GUARD: Daily loss ${dailyLossPct.toFixed(1)}% >= ${tradingState.maxDailyLoss}%`;
        } else {
          const symbolsToScan = tradingState.autoScanAllPairs ? [...SUPPORTED_SYMBOLS] : [tradingState.activeSymbol];
          const minConf = tradingState.minConfidence || 80;

          const candidates = await Promise.all(
            symbolsToScan.map(async (sym) => {
              const { candles } = await fetchMarketCandles(sym, '1m');
              if (candles.length < 30) return null;
              const sig = computeIndicatorsAndSignal(
                candles,
                sym,
                tradingState.stopLossPips,
                tradingState.takeProfitPips,
                minConf,
                tradingState.autoSlTp
              );
              if (sig.signal === 'HOLD' || sig.confidence < minConf) return null;

              // Higher-Timeframe (5m) trend confirmation filter
              if (tradingState.htfFilter) {
                const { candles: htfCandles } = await fetchMarketCandles(sym, '5m');
                if (htfCandles.length >= 25) {
                  const htfCloses = htfCandles.map((c) => c.close);
                  const htfEma9 = calcEMAArray(htfCloses, 9)[htfCloses.length - 1];
                  const htfEma21 = calcEMAArray(htfCloses, 21)[htfCloses.length - 1];
                  const htfRsi = calcRSI(htfCloses, 14);
                  const htfBullOk = htfEma9 >= htfEma21 && htfRsi >= 46 && htfRsi <= 72;
                  const htfBearOk = htfEma9 <= htfEma21 && htfRsi <= 54 && htfRsi >= 28;
                  if (sig.signal === 'BUY' && !htfBullOk) return null;
                  if (sig.signal === 'SELL' && !htfBearOk) return null;
                }
              }

              return { sym, sig, candleTime: candles[candles.length - 1].time };
            })
          );

          const validSetups = candidates
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
            .sort((a, b) => b.sig.confidence - a.sig.confidence);

          if (validSetups.length === 0) {
            tradingState.marketDirection = `WAITING FOR EMA 9 A+ SIGNAL (>=${minConf}%)`;
          } else {
            const freshSetup =
              validSetups.find((c) => !openPositions.some((p) => p.symbol === c.sym && p.type === c.sig.signal)) || null;

            // If an opposite A+ reversal (>= 85%) appears on a symbol we currently hold, close old opposing EA trades cleanly
            for (const setup of validSetups) {
              if (setup.sig.confidence >= 85) {
                const opposing = openPositions.filter(
                  (p) => p.magicNumber === 888101 && p.symbol === setup.sym && p.type !== setup.sig.signal
                );
                if (opposing.length > 0) {
                  for (const op of opposing) {
                    closePositionInternal(op, livePriceMap[op.symbol] ?? op.currentPrice);
                  }
                  openPositions = openPositions.filter(
                    (p) => !(p.magicNumber === 888101 && p.symbol === setup.sym && p.type !== setup.sig.signal)
                  );
                }
              }
            }

            if (freshSetup) {
              const { sym: targetSymbol, sig, candleTime: currentCandleTime } = freshSetup;
              tradingState.marketDirection = `${sig.setupQuality} EMA9 ${sig.signal} (${targetSymbol} ${sig.confidence}%)`;

              const alreadyEnteredThisCandle = openPositions.some(
                (p) => p.magicNumber === 888101 && p.symbol === targetSymbol && p.candleTimestamp === currentCandleTime
              );
              const availableSlots = Math.max(0, tradingState.maxPositions - openPositions.length);
              const batchCount = Math.min(tradingState.positionsPerTrade || 1, availableSlots);

              if (!alreadyEnteredThisCandle && batchCount > 0 && tradingState.lastProcessedCandleTime !== currentCandleTime) {
                tradingState.lastProcessedCandleTime = currentCandleTime;
                const cfg = SYMBOL_CONFIG[targetSymbol] || SYMBOL_CONFIG.XAUUSD;
                const entry = Number((livePriceMap[targetSymbol] ?? sig.price).toFixed(cfg.decimals));
                const { sl, tp, slDist } = computeAutoSlTp(
                  entry,
                  sig.signal as 'BUY' | 'SELL',
                  sig.ema50,
                  sig.atr,
                  targetSymbol,
                  tradingState.autoSlTp,
                  tradingState.stopLossPips,
                  tradingState.takeProfitPips
                );

                const dynamicLots = tradingState.autoLot
                  ? computeAutoLot(targetSymbol, sig.confidence, sig.atr, slDist)
                  : tradingState.lotSize;
                if (tradingState.autoLot) {
                  tradingState.lotSize = dynamicLots;
                }

                const nowStr = new Date().toLocaleTimeString();
                const batchPositions: Position[] = [];
                for (let i = 0; i < batchCount; i++) {
                  batchPositions.push({
                    id: `ea_${currentCandleTime}_${i}_${Math.random().toString(36).slice(2, 6)}`,
                    symbol: targetSymbol,
                    type: sig.signal as 'BUY' | 'SELL',
                    lots: dynamicLots,
                    openPrice: entry,
                    currentPrice: entry,
                    sl,
                    tp,
                    profit: 0,
                    magicNumber: 888101,
                    candleTimestamp: currentCandleTime,
                    time: nowStr,
                  });
                }
                openPositions = [...batchPositions, ...openPositions];
                tradingState.totalTrades += batchCount;
                tradingState.activeSymbol = targetSymbol;
              }
            } else {
              tradingState.marketDirection = `MANAGING OPEN EMA 9 POSITIONS (${validSetups[0].sym} ${validSetups[0].sig.confidence}%)`;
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
    const analysis = computeIndicatorsAndSignal(
      candles,
      symbol,
      tradingState.stopLossPips,
      tradingState.takeProfitPips,
      tradingState.minConfidence,
      tradingState.autoSlTp
    );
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
        const info = computeIndicatorsAndSignal(
          candles,
          sym,
          tradingState.stopLossPips,
          tradingState.takeProfitPips,
          tradingState.minConfidence,
          tradingState.autoSlTp
        );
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
          macdHist: info.macdHist,
          setupQuality: info.setupQuality,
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
    if (tradingState.autoTrading) {
      tradingState.lastProcessedCandleTime = 0;
    }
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
    const {
      autoLot,
      autoSlTp,
      autoManageAccount,
      riskPercent,
      lotSize,
      positionsPerTrade,
      maxPositions,
      autoScanAllPairs,
      minConfidence,
      htfFilter,
      useBreakEven,
      useTrailingStop,
      maxDailyLoss,
      stopLossPips,
      takeProfitPips,
      activeSymbol,
    } = req.body || {};

    if (autoLot !== undefined) tradingState.autoLot = Boolean(autoLot);
    if (autoSlTp !== undefined) tradingState.autoSlTp = Boolean(autoSlTp);
    if (autoManageAccount !== undefined) tradingState.autoManageAccount = Boolean(autoManageAccount);
    if (riskPercent !== undefined) tradingState.riskPercent = Math.min(5.0, Math.max(0.2, Number(riskPercent) || 1.0));
    if (lotSize !== undefined && !Number.isNaN(Number(lotSize))) {
      tradingState.lotSize = Number(Math.min(5.0, Math.max(0.01, Number(lotSize))).toFixed(2));
    }
    if (positionsPerTrade !== undefined && !Number.isNaN(Number(positionsPerTrade))) {
      const nextCount = Math.min(50, Math.max(1, Math.round(Number(positionsPerTrade))));
      tradingState.positionsPerTrade = nextCount;
      if (nextCount > tradingState.maxPositions) {
        tradingState.maxPositions = nextCount;
      }
    }
    if (maxPositions !== undefined && !Number.isNaN(Number(maxPositions))) {
      tradingState.maxPositions = Math.min(50, Math.max(1, Math.round(Number(maxPositions))));
      if (tradingState.positionsPerTrade > tradingState.maxPositions) {
        tradingState.positionsPerTrade = tradingState.maxPositions;
      }
    }
    if (autoScanAllPairs !== undefined) tradingState.autoScanAllPairs = Boolean(autoScanAllPairs);
    if (minConfidence !== undefined && !Number.isNaN(Number(minConfidence))) {
      tradingState.minConfidence = Math.min(95, Math.max(70, Math.round(Number(minConfidence))));
    }
    if (htfFilter !== undefined) tradingState.htfFilter = Boolean(htfFilter);
    if (useBreakEven !== undefined) tradingState.useBreakEven = Boolean(useBreakEven);
    if (useTrailingStop !== undefined) tradingState.useTrailingStop = Boolean(useTrailingStop);
    if (maxDailyLoss !== undefined && !Number.isNaN(Number(maxDailyLoss))) tradingState.maxDailyLoss = Number(maxDailyLoss);
    if (stopLossPips !== undefined && !Number.isNaN(Number(stopLossPips))) tradingState.stopLossPips = Number(stopLossPips);
    if (takeProfitPips !== undefined && !Number.isNaN(Number(takeProfitPips))) tradingState.takeProfitPips = Number(takeProfitPips);
    if (activeSymbol && SYMBOL_CONFIG[activeSymbol]) tradingState.activeSymbol = activeSymbol;

    if (tradingState.autoLot && lotSize === undefined) {
      tradingState.lotSize = computeAutoLot(tradingState.activeSymbol, 75, 0, 0);
    }

    res.json({ success: true, state: tradingState });
  });

  app.post('/api/execute-trade', async (req, res) => {
    const symbol = String(req.body?.symbol || tradingState.activeSymbol).toUpperCase();
    const type: 'BUY' | 'SELL' = req.body?.type === 'SELL' ? 'SELL' : 'BUY';
    const requestedCount = Math.min(50, Math.max(1, Math.round(Number(req.body?.count ?? tradingState.positionsPerTrade ?? 1))));

    const availableSlots = Math.max(0, tradingState.maxPositions - openPositions.length);
    if (availableSlots <= 0) {
      return res.status(400).json({ success: false, message: `Maximum ${tradingState.maxPositions} open positions reached.` });
    }

    const openCount = Math.min(requestedCount, availableSlots);
    const { candles, price } = await fetchMarketCandles(symbol, '1m');
    const sig =
      candles.length >= 2
        ? computeIndicatorsAndSignal(
            candles,
            symbol,
            tradingState.stopLossPips,
            tradingState.takeProfitPips,
            tradingState.minConfidence,
            tradingState.autoSlTp
          )
        : null;

    const cfg = SYMBOL_CONFIG[symbol] || SYMBOL_CONFIG.XAUUSD;
    const entry = Number(price.toFixed(cfg.decimals));
    const ema50 = sig?.ema50 ?? entry;
    const atr = sig?.atr ?? cfg.pipSize * 10;
    const { sl, tp, slDist } = computeAutoSlTp(
      entry,
      type,
      ema50,
      atr,
      symbol,
      tradingState.autoSlTp,
      tradingState.stopLossPips,
      tradingState.takeProfitPips
    );

    const lots = tradingState.autoLot
      ? computeAutoLot(symbol, sig?.confidence ?? 75, atr, slDist)
      : Number(Math.min(5.0, Math.max(0.01, Number(req.body?.lots || tradingState.lotSize))).toFixed(2));
    if (tradingState.autoLot) {
      tradingState.lotSize = lots;
    }

    const nowTs = Date.now();
    const timeStr = new Date().toLocaleTimeString();
    const createdPositions: Position[] = [];
    for (let i = 0; i < openCount; i++) {
      createdPositions.push({
        id: `pos_${nowTs}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        type,
        lots,
        openPrice: entry,
        currentPrice: entry,
        sl,
        tp,
        profit: 0.0,
        magicNumber: 888101,
        time: timeStr,
      });
    }

    openPositions = [...createdPositions, ...openPositions];
    tradingState.totalTrades += openCount;
    tradingState.activeSymbol = symbol;
    res.json({
      success: true,
      count: createdPositions.length,
      positions: createdPositions,
      position: createdPositions[0],
      openPositions,
      state: tradingState,
    });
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

  const readWorkspaceFile = (relPath: string): string => {
    const fullPath = path.join(process.cwd(), relPath);
    return fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : '';
  };

  const getMq5Code = () => readWorkspaceFile('mt5/AnwarAIScalper.mq5');
  const getFlutterCode = () => readWorkspaceFile('flutter_app/lib/main.dart');
  const getWorkflowCode = () => readWorkspaceFile('.github/workflows/build-apk.yml');

  const collectGithubProjectFiles = () => {
    const rootDir = process.cwd();
    const diskPaths = [
      'package.json',
      'server.ts',
      'index.html',
      'metadata.json',
      'tsconfig.json',
      'vite.config.ts',
      '.gitignore',
      '.env.example',
      'README.md',
      'src/App.tsx',
      'src/main.tsx',
      'src/index.css',
      'src/components/TradingChart.tsx',
      'mt5/AnwarAIScalper.mq5',
      'flutter_app/lib/main.dart',
      'flutter_app/pubspec.yaml',
      '.github/workflows/build-apk.yml',
    ];

    const files: Array<{ path: string; content: string }> = [];
    for (const rel of diskPaths) {
      const fullPath = path.join(rootDir, rel);
      if (fs.existsSync(fullPath)) {
        files.push({ path: rel, content: fs.readFileSync(fullPath, 'utf8') });
      }
    }

    return files;
  };

  app.get('/api/code/mq5', (req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.send(getMq5Code());
  });

  app.get('/api/code/flutter', (req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.send(getFlutterCode());
  });

  app.get('/api/code/workflow', (req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.send(getWorkflowCode());
  });

  app.get('/api/github-files', (req, res) => {
    const files = collectGithubProjectFiles();
    res.json({
      success: true,
      totalFiles: files.length,
      files: files.map((f) => ({
        path: f.path,
        size: Buffer.byteLength(f.content, 'utf8'),
        content: f.content,
      })),
    });
  });

  app.get('/api/github-bundle', (req, res) => {
    const files = collectGithubProjectFiles();
    const zipBuffer = buildZipArchive(files.map((f) => ({ name: f.path, content: f.content })));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="anwar-ai-trading-pro-github.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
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
