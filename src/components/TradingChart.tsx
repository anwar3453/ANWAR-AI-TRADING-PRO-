import React, { useEffect, useRef, useState } from 'react';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartIndicators {
  price: number;
  decimals: number;
  ema9: number;
  ema20: number;
  ema21: number;
  ema50: number;
  ema9Series: number[];
  ema21Series: number[];
  ema50Series: number[];
  rsi: number;
  atr: number;
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  entry: number;
  sl: number;
  tp: number;
  macdHist?: number;
  setupQuality?: 'A+' | 'A' | 'WAIT';
  rationale?: string;
}

interface OpenPosMarker {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  openPrice: number;
  sl: number;
  tp: number;
}

interface TradingChartProps {
  symbol: string;
  timeframe: string;
  candles: Candle[];
  indicators: ChartIndicators | null;
  openPositions: OpenPosMarker[];
  onTimeframeChange: (tf: string) => void;
}

export const TradingChart: React.FC<TradingChartProps> = ({
  symbol,
  timeframe,
  candles,
  indicators,
  openPositions,
  onTimeframeChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Visible candle count (zoom) & scroll offset from right
  const [visibleCount, setVisibleCount] = useState<number>(52);
  const [rightOffset, setRightOffset] = useState<number>(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const dragRef = useRef<{ dragging: boolean; startX: number; startOffset: number }>({
    dragging: false,
    startX: 0,
    startOffset: 0,
  });

  // Reset scroll offset when symbol or timeframe changes
  useEffect(() => {
    setRightOffset(0);
    setHoverIdx(null);
  }, [symbol, timeframe]);

  const decimals = indicators?.decimals ?? 2;

  const zoomIn = () => setVisibleCount((c) => Math.max(20, c - 10));
  const zoomOut = () => setVisibleCount((c) => Math.min(Math.max(30, candles.length), c + 12));

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || candles.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width <= 0 || height <= 0) return;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Chart layout regions
    const rightAxisWidth = 66;
    const bottomAxisHeight = 24;
    const topPad = 14;
    const plotW = Math.max(80, width - rightAxisWidth);
    const plotH = Math.max(100, height - bottomAxisHeight - topPad);

    // Clear background
    ctx.fillStyle = '#0d111a';
    ctx.fillRect(0, 0, width, height);

    // Slice visible window
    const clampedOffset = Math.max(0, Math.min(Math.max(0, candles.length - 10), rightOffset));
    const endIdx = candles.length - clampedOffset;
    const startIdx = Math.max(0, endIdx - visibleCount);
    const slice = candles.slice(startIdx, endIdx);
    if (slice.length === 0) return;

    const ema9Slice = indicators?.ema9Series?.slice(startIdx, endIdx) || [];
    const ema21Slice = indicators?.ema21Series?.slice(startIdx, endIdx) || [];
    const ema50Slice = indicators?.ema50Series?.slice(startIdx, endIdx) || [];

    // Compute min/max price in window (including EMAs & signal TP/SL if close)
    let minP = Infinity;
    let maxP = -Infinity;
    let maxVol = 1;
    for (let i = 0; i < slice.length; i++) {
      if (slice[i].low < minP) minP = slice[i].low;
      if (slice[i].high > maxP) maxP = slice[i].high;
      if (slice[i].volume > maxVol) maxVol = slice[i].volume;
      if (ema9Slice[i] !== undefined) {
        minP = Math.min(minP, ema9Slice[i]);
        maxP = Math.max(maxP, ema9Slice[i]);
      }
      if (ema21Slice[i] !== undefined) {
        minP = Math.min(minP, ema21Slice[i]);
        maxP = Math.max(maxP, ema21Slice[i]);
      }
      if (ema50Slice[i] !== undefined) {
        minP = Math.min(minP, ema50Slice[i]);
        maxP = Math.max(maxP, ema50Slice[i]);
      }
    }

    // Include signal TP/SL & open positions for this symbol in range
    const symbolPositions = openPositions.filter((p) => p.symbol === symbol);
    if (indicators) {
      minP = Math.min(minP, indicators.sl);
      maxP = Math.max(maxP, indicators.tp);
    }
    for (const p of symbolPositions) {
      minP = Math.min(minP, p.openPrice, p.sl, p.tp);
      maxP = Math.max(maxP, p.openPrice, p.sl, p.tp);
    }

    const rawRange = maxP - minP || Math.max(0.0001, maxP * 0.002);
    minP -= rawRange * 0.10;
    maxP += rawRange * 0.10;
    const priceRange = maxP - minP || 1;

    const yForPrice = (p: number) => topPad + ((maxP - p) / priceRange) * plotH;
    const stepX = plotW / Math.max(1, slice.length);
    const candleW = Math.max(2.5, Math.min(14, stepX * 0.66));

    // Grid lines (horizontal & vertical)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const hSteps = 5;
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';

    for (let i = 0; i <= hSteps; i++) {
      const p = minP + (priceRange * i) / hSteps;
      const y = Math.round(yForPrice(p)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.fillText(p.toFixed(decimals), plotW + 6, y + 3);
    }

    // Vertical time grid lines
    const vStep = Math.max(1, Math.floor(slice.length / 5));
    ctx.textAlign = 'center';
    for (let i = 0; i < slice.length; i += vStep) {
      const x = Math.round(i * stepX + stepX / 2) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, topPad);
      ctx.lineTo(x, topPad + plotH);
      ctx.stroke();

      const d = new Date(slice[i].time * 1000);
      const label =
        timeframe === '1d'
          ? `${d.getMonth() + 1}/${d.getDate()}`
          : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(label, x, height - 6);
    }

    // Volume histogram at bottom of plot
    const volMaxH = plotH * 0.16;
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i];
      const bull = c.close >= c.open;
      const vh = (c.volume / maxVol) * volMaxH;
      const x = i * stepX + (stepX - candleW) / 2;
      ctx.fillStyle = bull ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.22)';
      ctx.fillRect(x, topPad + plotH - vh, candleW, vh);
    }

    // Draw Candlesticks
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i];
      const bull = c.close >= c.open;
      const color = bull ? '#10b981' : '#f43f5e';
      const cx = i * stepX + stepX / 2;

      const yHigh = yForPrice(c.high);
      const yLow = yForPrice(c.low);
      const yOpen = yForPrice(c.open);
      const yClose = yForPrice(c.close);

      // Wick
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx, yHigh);
      ctx.lineTo(cx, yLow);
      ctx.stroke();

      // Body
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(cx - candleW / 2, bodyTop, candleW, bodyH);

      // Crossover BUY/SELL markers on candle
      if (i > 0 && ema9Slice[i] && ema21Slice[i] && ema9Slice[i - 1] && ema21Slice[i - 1]) {
        const crossedUp = ema9Slice[i - 1] <= ema21Slice[i - 1] && ema9Slice[i] > ema21Slice[i];
        const crossedDown = ema9Slice[i - 1] >= ema21Slice[i - 1] && ema9Slice[i] < ema21Slice[i];
        if (crossedUp) {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.moveTo(cx, yLow + 6);
          ctx.lineTo(cx - 4, yLow + 13);
          ctx.lineTo(cx + 4, yLow + 13);
          ctx.closePath();
          ctx.fill();
        } else if (crossedDown) {
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.moveTo(cx, yHigh - 6);
          ctx.lineTo(cx - 4, yHigh - 13);
          ctx.lineTo(cx + 4, yHigh - 13);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Helper to draw EMA line
    const drawEMA = (series: number[], color: string, lineWidth = 1.6) => {
      if (series.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      for (let i = 0; i < series.length; i++) {
        const x = i * stepX + stepX / 2;
        const y = yForPrice(series[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    // EMA 50 (Purple/Gold), EMA 21 (Amber), EMA 9 (Blue/Cyan)
    drawEMA(ema50Slice, '#a855f7', 1.4);
    drawEMA(ema21Slice, '#f59e0b', 1.8);
    drawEMA(ema9Slice, '#3b82f6', 1.8);

    // Helper to draw horizontal price tag on right axis
    const drawPriceLine = (price: number, label: string, color: string, dashed = false) => {
      const y = yForPrice(price);
      if (y < topPad || y > topPad + plotH) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      if (dashed) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();
      ctx.restore();

      const tagText = `${label ? label + ' ' : ''}${price.toFixed(decimals)}`;
      const tagW = rightAxisWidth - 4;
      ctx.fillStyle = color;
      ctx.fillRect(plotW + 2, y - 8, tagW, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tagText, plotW + 2 + tagW / 2, y + 3);
    };

    // Draw TP / SL / Entry lines from AI Signal
    if (indicators) {
      drawPriceLine(indicators.tp, 'TP', '#10b981', true);
      drawPriceLine(indicators.sl, 'SL', '#ef4444', true);
      const lastClose = slice[slice.length - 1].close;
      const lastBull = slice[slice.length - 1].close >= slice[slice.length - 1].open;
      drawPriceLine(lastClose, '', lastBull ? '#10b981' : '#f43f5e', true);
    }

    // Draw active open position lines
    for (const p of symbolPositions) {
      drawPriceLine(p.openPrice, p.type, '#3b82f6', false);
    }

    // Right axis separator line
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotW + 0.5, 0);
    ctx.lineTo(plotW + 0.5, height);
    ctx.stroke();

    // Crosshair on hover
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < slice.length) {
      const cx = hoverIdx * stepX + stepX / 2;
      const c = slice[hoverIdx];
      const cy = yForPrice(c.close);

      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, topPad);
      ctx.lineTo(cx, topPad + plotH);
      ctx.moveTo(0, cy);
      ctx.lineTo(plotW, cy);
      ctx.stroke();
      ctx.restore();
    }
  }, [candles, indicators, openPositions, visibleCount, rightOffset, hoverIdx, symbol, timeframe, decimals]);

  // Calculate active hovered candle or latest candle for OHLC bar
  const clampedOffset = Math.max(0, Math.min(Math.max(0, candles.length - 10), rightOffset));
  const endIdx = candles.length - clampedOffset;
  const startIdx = Math.max(0, endIdx - visibleCount);
  const visibleSlice = candles.slice(startIdx, endIdx);
  const activeCandle =
    hoverIdx !== null && visibleSlice[hoverIdx] ? visibleSlice[hoverIdx] : candles[candles.length - 1];
  const activeEma9 =
    hoverIdx !== null && indicators?.ema9Series?.[startIdx + hoverIdx]
      ? indicators.ema9Series[startIdx + hoverIdx]
      : indicators?.ema9;
  const activeEma21 =
    hoverIdx !== null && indicators?.ema21Series?.[startIdx + hoverIdx]
      ? indicators.ema21Series[startIdx + hoverIdx]
      : indicators?.ema21;
  const activeEma50 =
    hoverIdx !== null && indicators?.ema50Series?.[startIdx + hoverIdx]
      ? indicators.ema50Series[startIdx + hoverIdx]
      : indicators?.ema50;

  const handlePointerMove = (clientX: number) => {
    const container = containerRef.current;
    if (!container || visibleSlice.length === 0) return;
    const rect = container.getBoundingClientRect();
    const plotW = Math.max(80, rect.width - 66);

    if (dragRef.current.dragging) {
      const dx = clientX - dragRef.current.startX;
      const stepX = plotW / visibleSlice.length;
      const candleShift = Math.round(dx / Math.max(4, stepX));
      const nextOffset = Math.max(0, Math.min(Math.max(0, candles.length - 15), dragRef.current.startOffset + candleShift));
      setRightOffset(nextOffset);
      return;
    }

    const relX = clientX - rect.left;
    if (relX >= 0 && relX <= plotW) {
      const idx = Math.min(visibleSlice.length - 1, Math.max(0, Math.floor((relX / plotW) * visibleSlice.length)));
      setHoverIdx(idx);
    } else {
      setHoverIdx(null);
    }
  };

  return (
    <div className="bg-[#131722] border border-[#2A2E39] rounded-2xl p-3 sm:p-4 flex flex-col gap-2.5">
      {/* Top Toolbar: Symbol, Timeframes, Zoom */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-black text-white text-sm tracking-wide">{symbol}</span>
          <div className="flex bg-[#0d111a] rounded-lg p-0.5 border border-[#2A2E39] text-[11px]">
            {['1m', '5m', '15m', '30m', '1h', '4h', '1d'].map((tf) => (
              <button
                key={tf}
                onClick={() => onTimeframeChange(tf)}
                className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                  timeframe === tf ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={zoomIn}
            title="Zoom In"
            className="w-7 h-7 rounded-lg bg-[#0d111a] border border-[#2A2E39] text-gray-300 hover:text-white hover:border-blue-500 flex items-center justify-center text-sm font-bold cursor-pointer"
          >
            +
          </button>
          <button
            onClick={zoomOut}
            title="Zoom Out"
            className="w-7 h-7 rounded-lg bg-[#0d111a] border border-[#2A2E39] text-gray-300 hover:text-white hover:border-blue-500 flex items-center justify-center text-sm font-bold cursor-pointer"
          >
            −
          </button>
          {rightOffset > 0 && (
            <button
              onClick={() => setRightOffset(0)}
              className="px-2 py-1 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-400 text-[10px] font-bold cursor-pointer"
            >
              Live →
            </button>
          )}
        </div>
      </div>

      {/* OHLC + EMA9 / EMA21 / EMA50 Legend Strip */}
      {activeCandle && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono border-b border-[#2A2E39] pb-2">
          <span className="text-gray-400 font-bold">
            {symbol} · {timeframe}
          </span>
          <span className="text-gray-300">O {activeCandle.open.toFixed(decimals)}</span>
          <span className="text-emerald-400">H {activeCandle.high.toFixed(decimals)}</span>
          <span className="text-rose-400">L {activeCandle.low.toFixed(decimals)}</span>
          <span className={activeCandle.close >= activeCandle.open ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
            C {activeCandle.close.toFixed(decimals)}
          </span>
          {activeEma9 !== undefined && <span className="text-blue-400 font-bold">EMA9 {activeEma9.toFixed(decimals)}</span>}
          {activeEma21 !== undefined && <span className="text-amber-400 font-bold">EMA21 {activeEma21.toFixed(decimals)}</span>}
          {activeEma50 !== undefined && <span className="text-purple-400 font-bold">EMA50 {activeEma50.toFixed(decimals)}</span>}
        </div>
      )}

      {/* Interactive High-DPI Canvas */}
      <div
        ref={containerRef}
        className="relative w-full h-[320px] sm:h-[380px] rounded-xl overflow-hidden border border-[#1E222D] touch-pan-y cursor-crosshair"
        onMouseDown={(e) => {
          dragRef.current = { dragging: true, startX: e.clientX, startOffset: rightOffset };
        }}
        onMouseMove={(e) => handlePointerMove(e.clientX)}
        onMouseUp={() => {
          dragRef.current.dragging = false;
        }}
        onMouseLeave={() => {
          dragRef.current.dragging = false;
          setHoverIdx(null);
        }}
        onTouchStart={(e) => {
          if (e.touches[0]) {
            dragRef.current = { dragging: true, startX: e.touches[0].clientX, startOffset: rightOffset };
          }
        }}
        onTouchMove={(e) => {
          if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
        }}
        onTouchEnd={() => {
          dragRef.current.dragging = false;
        }}
        onWheel={(e) => {
          e.preventDefault();
          if (e.deltaY < 0) zoomIn();
          else zoomOut();
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
        {candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-400">
            Loading live market candles...
          </div>
        )}
      </div>
    </div>
  );
};
