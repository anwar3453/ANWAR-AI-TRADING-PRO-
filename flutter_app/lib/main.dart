// ANWAR AI TRADING PRO - Complete Standalone Native Android Trading Terminal
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'package:flutter/material.dart';

void main() {
  runApp(const AnwarAITradingApp());
}

class AnwarAITradingApp extends StatelessWidget {
  const AnwarAITradingApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ANWAR AI TRADING PRO',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF0A0B0E),
        primaryColor: const Color(0xFFD4AF37),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFFD4AF37),
          secondary: Color(0xFFF3E5AB),
          surface: Color(0xFF131722),
        ),
      ),
      home: const RootShell(),
    );
  }
}

class SymbolMeta {
  final String symbol;
  final String source; // 'binance' or 'yahoo'
  final String ticker;
  final int decimals;
  final double pipSize;
  final double contractValuePerLot;
  final double fallbackPrice;

  const SymbolMeta({
    required this.symbol,
    required this.source,
    required this.ticker,
    required this.decimals,
    required this.pipSize,
    required this.contractValuePerLot,
    required this.fallbackPrice,
  });
}

const List<SymbolMeta> kSymbols = [
  SymbolMeta(
    symbol: 'XAUUSD',
    source: 'binance',
    ticker: 'PAXGUSDT',
    decimals: 2,
    pipSize: 0.1,
    contractValuePerLot: 100,
    fallbackPrice: 3738.50,
  ),
  SymbolMeta(
    symbol: 'BTCUSD',
    source: 'binance',
    ticker: 'BTCUSDT',
    decimals: 2,
    pipSize: 1.0,
    contractValuePerLot: 1,
    fallbackPrice: 47550.00,
  ),
  SymbolMeta(
    symbol: 'ETHUSD',
    source: 'binance',
    ticker: 'ETHUSDT',
    decimals: 2,
    pipSize: 0.1,
    contractValuePerLot: 10,
    fallbackPrice: 1435.00,
  ),
  SymbolMeta(
    symbol: 'EURUSD',
    source: 'yahoo',
    ticker: 'EURUSD=X',
    decimals: 5,
    pipSize: 0.0001,
    contractValuePerLot: 100000,
    fallbackPrice: 1.08660,
  ),
  SymbolMeta(
    symbol: 'GBPUSD',
    source: 'yahoo',
    ticker: 'GBPUSD=X',
    decimals: 5,
    pipSize: 0.0001,
    contractValuePerLot: 100000,
    fallbackPrice: 1.30140,
  ),
  SymbolMeta(
    symbol: 'USDJPY',
    source: 'yahoo',
    ticker: 'USDJPY=X',
    decimals: 3,
    pipSize: 0.01,
    contractValuePerLot: 650,
    fallbackPrice: 160.760,
  ),
  SymbolMeta(
    symbol: 'XAGUSD',
    source: 'yahoo',
    ticker: 'SI=F',
    decimals: 3,
    pipSize: 0.001,
    contractValuePerLot: 5000,
    fallbackPrice: 45.210,
  ),
];

class Candle {
  final int time;
  final double open;
  final double high;
  final double low;
  final double close;
  final double volume;

  Candle({
    required this.time,
    required this.open,
    required this.high,
    required this.low,
    required this.close,
    required this.volume,
  });
}

class SignalAnalysis {
  final String symbol;
  final double price;
  final int decimals;
  final double ema9;
  final double ema21;
  final double ema50;
  final double rsi;
  final double atr;
  final double macdHist;
  final String direction; // BULLISH | BEARISH | NEUTRAL
  final String signal; // BUY | SELL | HOLD
  final int confidence;
  final String setupQuality; // A+ | A | WAIT
  final double entry;
  final double sl;
  final double tp;
  final String rationale;
  final String source;

  SignalAnalysis({
    required this.symbol,
    required this.price,
    required this.decimals,
    required this.ema9,
    required this.ema21,
    required this.ema50,
    required this.rsi,
    required this.atr,
    required this.macdHist,
    required this.direction,
    required this.signal,
    required this.confidence,
    required this.setupQuality,
    required this.entry,
    required this.sl,
    required this.tp,
    required this.rationale,
    required this.source,
  });
}

class OpenPosition {
  final String id;
  final String symbol;
  final String type; // BUY | SELL
  final double lots;
  final double openPrice;
  double currentPrice;
  double sl;
  double tp;
  double profit;
  final String time;

  OpenPosition({
    required this.id,
    required this.symbol,
    required this.type,
    required this.lots,
    required this.openPrice,
    required this.currentPrice,
    required this.sl,
    required this.tp,
    required this.profit,
    required this.time,
  });
}

class ClosedTrade {
  final String id;
  final String symbol;
  final String type;
  final double lots;
  final double openPrice;
  final double closePrice;
  final double profit;
  final String time;

  ClosedTrade({
    required this.id,
    required this.symbol,
    required this.type,
    required this.lots,
    required this.openPrice,
    required this.closePrice,
    required this.profit,
    required this.time,
  });
}

class MarketEngine {
  static SymbolMeta metaFor(String symbol) {
    return kSymbols.firstWhere(
      (s) => s.symbol == symbol,
      orElse: () => kSymbols.first,
    );
  }

  static Future<Map<String, dynamic>> fetchCandles(
    String symbol,
    String tf,
    Map<String, double> livePriceMap,
  ) async {
    final cfg = metaFor(symbol);
    final List<Candle> candles = [];
    String sourceLabel = cfg.source.toUpperCase();

    final client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
    try {
      if (cfg.source == 'binance') {
        final uri = Uri.parse(
          'https://api.binance.com/api/v3/klines?symbol=${cfg.ticker}&interval=$tf&limit=120',
        );
        final req = await client.getUrl(uri);
        final resp = await req.close();
        if (resp.statusCode == 200) {
          final body = await resp.transform(utf8.decoder).join();
          final List<dynamic> raw = jsonDecode(body) as List<dynamic>;
          for (final item in raw) {
            final row = item as List<dynamic>;
            candles.add(Candle(
              time: (num.parse(row[0].toString()) ~/ 1000),
              open: double.parse(row[1].toString()),
              high: double.parse(row[2].toString()),
              low: double.parse(row[3].toString()),
              close: double.parse(row[4].toString()),
              volume: double.tryParse(row[5].toString()) ?? 1.0,
            ));
          }
          sourceLabel = 'BINANCE LIVE';
        }
      } else {
        final yahooInterval = (tf == '1h' || tf == '4h') ? '60m' : tf;
        final yahooRange = tf == '1d'
            ? '6mo'
            : (tf == '4h' || tf == '1h')
                ? '1mo'
                : (tf == '15m' || tf == '30m')
                    ? '5d'
                    : '1d';
        final uri = Uri.parse(
          'https://query1.finance.yahoo.com/v8/finance/chart/${Uri.encodeComponent(cfg.ticker)}?interval=$yahooInterval&range=$yahooRange',
        );
        final req = await client.getUrl(uri);
        req.headers.set('User-Agent', 'Mozilla/5.0');
        final resp = await req.close();
        if (resp.statusCode == 200) {
          final body = await resp.transform(utf8.decoder).join();
          final jsonMap = jsonDecode(body) as Map<String, dynamic>;
          final chart = jsonMap['chart'] as Map<String, dynamic>?;
          final results = chart?['result'] as List<dynamic>?;
          if (results != null && results.isNotEmpty) {
            final first = results[0] as Map<String, dynamic>;
            final timestamps = (first['timestamp'] as List<dynamic>?) ?? [];
            final indicators = first['indicators'] as Map<String, dynamic>?;
            final quotes = indicators?['quote'] as List<dynamic>?;
            if (quotes != null && quotes.isNotEmpty) {
              final q = quotes[0] as Map<String, dynamic>;
              final opens = (q['open'] as List<dynamic>?) ?? [];
              final highs = (q['high'] as List<dynamic>?) ?? [];
              final lows = (q['low'] as List<dynamic>?) ?? [];
              final closes = (q['close'] as List<dynamic>?) ?? [];
              final vols = (q['volume'] as List<dynamic>?) ?? [];
              for (int i = 0; i < timestamps.length; i++) {
                if (i < opens.length &&
                    opens[i] != null &&
                    highs[i] != null &&
                    lows[i] != null &&
                    closes[i] != null) {
                  candles.add(Candle(
                    time: int.parse(timestamps[i].toString()),
                    open: (opens[i] as num).toDouble(),
                    high: (highs[i] as num).toDouble(),
                    low: (lows[i] as num).toDouble(),
                    close: (closes[i] as num).toDouble(),
                    volume: (i < vols.length && vols[i] != null)
                        ? (vols[i] as num).toDouble()
                        : 10.0,
                  ));
                }
              }
              if (candles.length > 120) {
                candles.removeRange(0, candles.length - 120);
              }
              sourceLabel = 'YAHOO LIVE';
            }
          }
        }
      }
    } catch (_) {
      // Fallback handled cleanly below if offline
    } finally {
      client.close();
    }

    if (candles.isEmpty) {
      final rnd = math.Random();
      double prev = livePriceMap[symbol] ?? cfg.fallbackPrice;
      final nowSec = DateTime.now().millisecondsSinceEpoch ~/ 1000;
      const stepSec = 60;
      for (int i = 89; i >= 0; i--) {
        final delta = (rnd.nextDouble() - 0.49) * cfg.pipSize * 4;
        final o = prev;
        final c = double.parse((o + delta).toStringAsFixed(cfg.decimals));
        final h = double.parse(
          (math.max(o, c) + rnd.nextDouble() * cfg.pipSize * 2)
              .toStringAsFixed(cfg.decimals),
        );
        final l = double.parse(
          (math.min(o, c) - rnd.nextDouble() * cfg.pipSize * 2)
              .toStringAsFixed(cfg.decimals),
        );
        candles.add(Candle(
          time: nowSec - i * stepSec,
          open: o,
          high: h,
          low: l,
          close: c,
          volume: 30 + rnd.nextDouble() * 70,
        ));
        prev = c;
      }
      sourceLabel = 'LOCAL SIM';
    }

    final latest = candles.last.close;
    livePriceMap[symbol] = latest;
    return {'candles': candles, 'price': latest, 'source': sourceLabel};
  }

  static List<double> calcEma(List<double> values, int period) {
    if (values.isEmpty) return [];
    final k = 2.0 / (period + 1);
    final out = <double>[values[0]];
    for (int i = 1; i < values.length; i++) {
      out.add(values[i] * k + out[i - 1] * (1 - k));
    }
    return out;
  }

  static double calcRsi(List<double> closes, {int period = 14}) {
    if (closes.length < period + 1) return 50.0;
    double gains = 0;
    double losses = 0;
    for (int i = closes.length - period; i < closes.length; i++) {
      final diff = closes[i] - closes[i - 1];
      if (diff >= 0) {
        gains += diff;
      } else {
        losses -= diff;
      }
    }
    final avgGain = gains / period;
    final avgLoss = losses / period;
    if (avgLoss == 0) return 100.0;
    final rs = avgGain / avgLoss;
    return double.parse((100 - 100 / (1 + rs)).toStringAsFixed(2));
  }

  static double calcAtr(List<Candle> candles, {int period = 14}) {
    if (candles.length < 2) return 0.0;
    final start = math.max(1, candles.length - period);
    double sum = 0;
    int count = 0;
    for (int i = start; i < candles.length; i++) {
      final c = candles[i];
      final prevC = candles[i - 1].close;
      final tr = math.max(
        c.high - c.low,
        math.max((c.high - prevC).abs(), (c.low - prevC).abs()),
      );
      sum += tr;
      count++;
    }
    return count > 0 ? sum / count : 0.0;
  }

  static Map<String, double> calcMacd(List<double> closes) {
    if (closes.length < 30) {
      return {'hist': 0.0, 'prevHist': 0.0};
    }
    final ema12 = calcEma(closes, 12);
    final ema26 = calcEma(closes, 26);
    final macdLine = List<double>.generate(
      closes.length,
      (i) => ema12[i] - ema26[i],
    );
    final signalLine = calcEma(macdLine, 9);
    final last = closes.length - 1;
    final prev = math.max(0, last - 1);
    return {
      'hist': macdLine[last] - signalLine[last],
      'prevHist': macdLine[prev] - signalLine[prev],
    };
  }

  static Map<String, double> computeAutoSlTp({
    required double entry,
    required String side,
    required double ema50,
    required double atr,
    required String symbol,
    required bool autoSlTp,
    required int stopLossPips,
    required int takeProfitPips,
  }) {
    final cfg = metaFor(symbol);
    if (!autoSlTp) {
      final slDist = math.max(stopLossPips * cfg.pipSize, atr * 1.4);
      final tpDist = math.max(takeProfitPips * cfg.pipSize, atr * 2.2);
      final sl = side == 'SELL'
          ? double.parse((entry + slDist).toStringAsFixed(cfg.decimals))
          : double.parse((entry - slDist).toStringAsFixed(cfg.decimals));
      final tp = side == 'SELL'
          ? double.parse((entry - tpDist).toStringAsFixed(cfg.decimals))
          : double.parse((entry + tpDist).toStringAsFixed(cfg.decimals));
      return {'sl': sl, 'tp': tp, 'slDist': slDist};
    }

    final ema50Buffer = math.max(atr * 0.45, cfg.pipSize * 4);
    final minSlDist = math.max(atr * 0.9, cfg.pipSize * 8);
    final maxSlDist = math.max(atr * 4.5, cfg.pipSize * 65);

    double sl;
    if (side == 'BUY') {
      final belowEma50 = ema50 - ema50Buffer;
      final minValid = entry - maxSlDist;
      final maxValid = entry - minSlDist;
      sl = double.parse(
        math.min(maxValid, math.max(minValid, belowEma50)).toStringAsFixed(cfg.decimals),
      );
    } else {
      final aboveEma50 = ema50 + ema50Buffer;
      final minValid = entry + minSlDist;
      final maxValid = entry + maxSlDist;
      sl = double.parse(
        math.max(minValid, math.min(maxValid, aboveEma50)).toStringAsFixed(cfg.decimals),
      );
    }

    final slDist = (entry - sl).abs();
    final tpDist = slDist * 2.0;
    final tp = side == 'BUY'
        ? double.parse((entry + tpDist).toStringAsFixed(cfg.decimals))
        : double.parse((entry - tpDist).toStringAsFixed(cfg.decimals));
    return {'sl': sl, 'tp': tp, 'slDist': slDist};
  }

  static SignalAnalysis analyze(
    List<Candle> candles,
    String symbol,
    String source, {
    int minConfidence = 80,
    bool autoSlTp = true,
    int stopLossPips = 18,
    int takeProfitPips = 28,
  }) {
    final cfg = metaFor(symbol);
    final closes = candles.map((c) => c.close).toList();
    final ema9Arr = calcEma(closes, 9);
    final ema21Arr = calcEma(closes, 21);
    final ema50Arr = calcEma(closes, 50);

    final lastIdx = candles.length - 1;
    final prevIdx = math.max(0, lastIdx - 1);
    final price = closes[lastIdx];
    final ema9 = ema9Arr[lastIdx];
    final ema9Prev = ema9Arr[prevIdx];
    final ema21 = ema21Arr[lastIdx];
    final ema21Prev = ema21Arr[prevIdx];
    final ema50 = ema50Arr[lastIdx];
    final rsi = calcRsi(closes);
    final atr = calcAtr(candles);
    final macd = calcMacd(closes);

    final cur = candles[lastIdx];
    final prev = candles[prevIdx];
    final touchZ = math.max(atr * 1.15, cfg.pipSize * 6);

    final bullAtEma9 =
        ((price - ema9).abs() <= touchZ ||
            (cur.low <= ema9 + touchZ * 0.5 && price >= ema9 - touchZ * 0.35)) &&
        price >= ema21;
    final bearAtEma9 =
        ((price - ema9).abs() <= touchZ ||
            (cur.high >= ema9 - touchZ * 0.5 && price <= ema9 + touchZ * 0.35)) &&
        price <= ema21;

    int bullScore = 0;
    if (ema9 > ema21 && ema21 > ema50) bullScore += 25;
    if (ema9 > ema9Prev && ema21 >= ema21Prev) bullScore += 15;
    if (bullAtEma9) bullScore += 20;
    if (rsi >= 47 && rsi <= 68) bullScore += 15;
    if (macd['hist']! > 0 && macd['hist']! >= macd['prevHist']! * 0.85) bullScore += 15;
    if (prev.close > prev.open) bullScore += 10;

    int bearScore = 0;
    if (ema9 < ema21 && ema21 < ema50) bearScore += 25;
    if (ema9 < ema9Prev && ema21 <= ema21Prev) bearScore += 15;
    if (bearAtEma9) bearScore += 20;
    if (rsi <= 53 && rsi >= 32) bearScore += 15;
    if (macd['hist']! < 0 && macd['hist']! <= macd['prevHist']! * 0.85) bearScore += 15;
    if (prev.close < prev.open) bearScore += 10;

    String direction = 'NEUTRAL';
    String signal = 'HOLD';
    int confidence = math.max(45, math.max(bullScore, bearScore));

    if (bullScore >= minConfidence && bullScore > bearScore) {
      direction = 'BULLISH';
      signal = 'BUY';
      confidence = bullScore;
    } else if (bearScore >= minConfidence && bearScore > bullScore) {
      direction = 'BEARISH';
      signal = 'SELL';
      confidence = bearScore;
    } else if (bullScore > bearScore) {
      direction = 'BULLISH';
    } else if (bearScore > bullScore) {
      direction = 'BEARISH';
    }

    final setupQuality = confidence >= minConfidence
        ? 'A+'
        : confidence >= 65
            ? 'A'
            : 'WAIT';

    final side = signal == 'SELL' || direction == 'BEARISH' ? 'SELL' : 'BUY';
    final sltp = computeAutoSlTp(
      entry: price,
      side: side,
      ema50: ema50,
      atr: atr,
      symbol: symbol,
      autoSlTp: autoSlTp,
      stopLossPips: stopLossPips,
      takeProfitPips: takeProfitPips,
    );

    final rationale = signal == 'HOLD'
        ? 'WAIT: Confluence $confidence% (<$minConfidence%). Monitoring EMA 9 pullback + EMA 50 SL alignment.'
        : 'A+ EMA 9 ENTRY ($confidence%): $signal $symbol @ ${price.toStringAsFixed(cfg.decimals)} | Auto SL beyond EMA 50 (${sltp['sl']!.toStringAsFixed(cfg.decimals)}) | 1:2 TP (${sltp['tp']!.toStringAsFixed(cfg.decimals)}).';

    return SignalAnalysis(
      symbol: symbol,
      price: double.parse(price.toStringAsFixed(cfg.decimals)),
      decimals: cfg.decimals,
      ema9: double.parse(ema9.toStringAsFixed(cfg.decimals)),
      ema21: double.parse(ema21.toStringAsFixed(cfg.decimals)),
      ema50: double.parse(ema50.toStringAsFixed(cfg.decimals)),
      rsi: rsi,
      atr: atr,
      macdHist: macd['hist']!,
      direction: direction,
      signal: signal,
      confidence: confidence,
      setupQuality: setupQuality,
      entry: double.parse(price.toStringAsFixed(cfg.decimals)),
      sl: sltp['sl']!,
      tp: sltp['tp']!,
      rationale: rationale,
      source: source,
    );
  }
}

class RootShell extends StatefulWidget {
  const RootShell({super.key});

  @override
  State<RootShell> createState() => _RootShellState();
}

class _RootShellState extends State<RootShell> {
  int _navIndex = 0;
  String _selectedSymbol = 'XAUUSD';
  String _selectedTimeframe = '1m';

  // Account & Strategy State
  double _balance = 10450.75;
  double _equity = 10450.75;
  double _dailyProfit = 0.0;
  double _totalProfit = 0.0;
  int _winningTrades = 120;
  int _losingTrades = 22;

  bool _autoTrading = false;
  bool _autoLot = true;
  bool _autoSlTp = true;
  bool _autoManageAccount = true;
  bool _autoScanAllPairs = true;
  bool _useBreakEven = true;
  bool _useTrailingStop = true;
  double _riskPercent = 1.0;
  double _lotSize = 0.10;
  int _positionsPerTrade = 10;
  int _maxPositions = 20;
  int _minConfidence = 80;
  double _maxDailyLoss = 3.0;
  int _stopLossPips = 18;
  int _takeProfitPips = 28;

  final Map<String, double> _livePriceMap = {
    for (final s in kSymbols) s.symbol: s.fallbackPrice,
  };
  List<Candle> _chartCandles = [];
  SignalAnalysis? _chartSignal;
  final Map<String, SignalAnalysis> _allSignals = {};
  final List<OpenPosition> _openPositions = [];
  final List<ClosedTrade> _history = [];

  Timer? _marketTimer;
  Timer? _tickTimer;
  bool _loadingChart = true;
  int _lastAutoCandleTime = 0;

  @override
  void initState() {
    super.initState();
    _refreshAllMarketData();
    _marketTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      _refreshAllMarketData();
    });
    _tickTimer = Timer.periodic(const Duration(seconds: 2), (_) {
      _processOpenPositionsTick();
    });
  }

  @override
  void dispose() {
    _marketTimer?.cancel();
    _tickTimer?.cancel();
    super.dispose();
  }

  double get _winRate {
    final total = _winningTrades + _losingTrades;
    if (total == 0) return 0.0;
    return double.parse(((_winningTrades / total) * 100).toStringAsFixed(1));
  }

  Future<void> _refreshAllMarketData() async {
    final chartRes = await MarketEngine.fetchCandles(
      _selectedSymbol,
      _selectedTimeframe,
      _livePriceMap,
    );
    final candles = chartRes['candles'] as List<Candle>;
    final src = chartRes['source'] as String;
    final analysis = MarketEngine.analyze(
      candles,
      _selectedSymbol,
      src,
      minConfidence: _minConfidence,
      autoSlTp: _autoSlTp,
      stopLossPips: _stopLossPips,
      takeProfitPips: _takeProfitPips,
    );

    final Map<String, SignalAnalysis> updatedSignals = {
      _selectedSymbol: analysis,
    };

    for (final meta in kSymbols) {
      if (meta.symbol == _selectedSymbol) continue;
      final res = await MarketEngine.fetchCandles(
        meta.symbol,
        _selectedTimeframe,
        _livePriceMap,
      );
      final cList = res['candles'] as List<Candle>;
      final sLabel = res['source'] as String;
      updatedSignals[meta.symbol] = MarketEngine.analyze(
        cList,
        meta.symbol,
        sLabel,
        minConfidence: _minConfidence,
        autoSlTp: _autoSlTp,
        stopLossPips: _stopLossPips,
        takeProfitPips: _takeProfitPips,
      );
    }

    if (!mounted) return;
    setState(() {
      _chartCandles = candles;
      _chartSignal = analysis;
      _allSignals.addAll(updatedSignals);
      _loadingChart = false;
    });

    if (_autoTrading) {
      _runAutoTraderCycle(candles);
    }
  }

  double _computeAutoLot(String symbol, int confidence, double slDist) {
    final cfg = MarketEngine.metaFor(symbol);
    final lossLimit = _balance * (_maxDailyLoss / 100.0);
    final ddFactor = _dailyProfit < 0
        ? math.max(0.25, 1.0 - (_dailyProfit.abs() / math.max(1.0, lossLimit)))
        : 1.0;
    final batch = math.max(1, _positionsPerTrade);
    final riskBudget = (_balance * (_riskPercent / 100.0) * ddFactor) / batch;
    final riskDist = math.max(slDist, cfg.pipSize * 10);
    final lossPerLot = math.max(1.0, riskDist * cfg.contractValuePerLot);
    double raw = riskBudget / lossPerLot;
    if (confidence >= 90) raw *= 1.25;
    if (_equity > _balance) raw *= 1.1;
    final clamped = math.min(5.0, math.max(0.01, raw));
    return double.parse(clamped.toStringAsFixed(2));
  }

  void _runAutoTraderCycle(List<Candle> latestChartCandles) {
    final maxAllowedDailyLoss = -(_balance * (_maxDailyLoss / 100.0));
    if (_autoManageAccount && _dailyProfit <= maxAllowedDailyLoss) {
      setState(() => _autoTrading = false);
      _showToast('Daily Loss Guard reached (${_maxDailyLoss.toStringAsFixed(1)}%). Auto paused.');
      return;
    }

    if (_openPositions.length >= _maxPositions) return;

    final nowCandle = latestChartCandles.isNotEmpty
        ? latestChartCandles.last.time
        : DateTime.now().millisecondsSinceEpoch ~/ 60000;
    if (nowCandle == _lastAutoCandleTime) return;

    SignalAnalysis? best;
    if (_autoScanAllPairs) {
      for (final sig in _allSignals.values) {
        if ((sig.signal == 'BUY' || sig.signal == 'SELL') &&
            sig.confidence >= _minConfidence) {
          if (best == null || sig.confidence > best.confidence) {
            best = sig;
          }
        }
      }
    } else {
      final cur = _allSignals[_selectedSymbol];
      if (cur != null &&
          (cur.signal == 'BUY' || cur.signal == 'SELL') &&
          cur.confidence >= _minConfidence) {
        best = cur;
      }
    }

    if (best != null) {
      _lastAutoCandleTime = nowCandle;
      _executeBatchOrder(
        symbol: best.symbol,
        side: best.signal,
        count: _positionsPerTrade,
        analysis: best,
      );
    }
  }

  void _executeBatchOrder({
    required String symbol,
    required String side,
    required int count,
    SignalAnalysis? analysis,
  }) {
    final availableSlots = math.max(0, _maxPositions - _openPositions.length);
    if (availableSlots <= 0) {
      _showToast('Max $_maxPositions open positions reached.');
      return;
    }

    final openCount = math.min(count, availableSlots);
    final cfg = MarketEngine.metaFor(symbol);
    final sig = analysis ?? _allSignals[symbol];
    final entry = double.parse(
      (_livePriceMap[symbol] ?? cfg.fallbackPrice).toStringAsFixed(cfg.decimals),
    );
    final ema50 = sig?.ema50 ?? entry;
    final atr = sig?.atr ?? cfg.pipSize * 10;

    final sltp = MarketEngine.computeAutoSlTp(
      entry: entry,
      side: side,
      ema50: ema50,
      atr: atr,
      symbol: symbol,
      autoSlTp: _autoSlTp,
      stopLossPips: _stopLossPips,
      takeProfitPips: _takeProfitPips,
    );

    final lots = _autoLot
        ? _computeAutoLot(symbol, sig?.confidence ?? 80, sltp['slDist']!)
        : _lotSize;
    final now = DateTime.now();
    final timeStr =
        '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}:${now.second.toString().padLeft(2, '0')}';

    setState(() {
      if (_autoLot) _lotSize = lots;
      for (int i = 0; i < openCount; i++) {
        _openPositions.insert(
          0,
          OpenPosition(
            id: '${now.millisecondsSinceEpoch}_$i',
            symbol: symbol,
            type: side,
            lots: lots,
            openPrice: entry,
            currentPrice: entry,
            sl: sltp['sl']!,
            tp: sltp['tp']!,
            profit: 0.0,
            time: timeStr,
          ),
        );
      }
    });
    _showToast('Opened $openCount x $side $symbol (${lots.toStringAsFixed(2)} lot)');
  }

  void _processOpenPositionsTick() {
    if (_openPositions.isEmpty) {
      if (_equity != _balance) {
        setState(() => _equity = double.parse(_balance.toStringAsFixed(2)));
      }
      return;
    }

    final rnd = math.Random();
    final List<OpenPosition> toClose = [];
    final List<double> closePrices = [];

    for (final p in _openPositions) {
      final cfg = MarketEngine.metaFor(p.symbol);
      final base = _livePriceMap[p.symbol] ?? p.currentPrice;
      final micro = (rnd.nextDouble() - 0.5) * cfg.pipSize * 0.4;
      final market = double.parse((base + micro).toStringAsFixed(cfg.decimals));
      p.currentPrice = market;

      final diff = p.type == 'BUY' ? (market - p.openPrice) : (p.openPrice - market);
      p.profit = double.parse(
        (diff * cfg.contractValuePerLot * p.lots).toStringAsFixed(2),
      );

      final tpDist = (p.tp - p.openPrice).abs();
      final slDist = (p.openPrice - p.sl).abs();

      if (_useBreakEven && tpDist > 0 && diff >= tpDist * 0.35) {
        if (p.type == 'BUY') {
          final be = double.parse((p.openPrice + cfg.pipSize).toStringAsFixed(cfg.decimals));
          if (p.sl < be) p.sl = be;
        } else {
          final be = double.parse((p.openPrice - cfg.pipSize).toStringAsFixed(cfg.decimals));
          if (p.sl > be) p.sl = be;
        }
      }

      if (_useTrailingStop && tpDist > 0 && diff >= tpDist * 0.55) {
        final trail = math.max(cfg.pipSize * 5, slDist * 0.5);
        if (p.type == 'BUY') {
          final nextSl = double.parse((market - trail).toStringAsFixed(cfg.decimals));
          if (nextSl > p.sl) p.sl = nextSl;
        } else {
          final nextSl = double.parse((market + trail).toStringAsFixed(cfg.decimals));
          if (nextSl < p.sl) p.sl = nextSl;
        }
      }

      final hitTp = (p.type == 'BUY' && market >= p.tp) || (p.type == 'SELL' && market <= p.tp);
      final hitSl = (p.type == 'BUY' && market <= p.sl) || (p.type == 'SELL' && market >= p.sl);
      if (hitTp || hitSl) {
        toClose.add(p);
        closePrices.add(market);
      }
    }

    setState(() {
      for (int i = 0; i < toClose.length; i++) {
        _closePositionInternal(toClose[i], closePrices[i]);
        _openPositions.remove(toClose[i]);
      }
      final floating = _openPositions.fold<double>(0.0, (s, p) => s + p.profit);
      _equity = double.parse((_balance + floating).toStringAsFixed(2));
    });
  }

  void _closePositionInternal(OpenPosition pos, double closePrice) {
    final cfg = MarketEngine.metaFor(pos.symbol);
    final diff = pos.type == 'BUY'
        ? (closePrice - pos.openPrice)
        : (pos.openPrice - closePrice);
    final profit = double.parse(
      (diff * cfg.contractValuePerLot * pos.lots).toStringAsFixed(2),
    );
    _balance = double.parse((_balance + profit).toStringAsFixed(2));
    _dailyProfit = double.parse((_dailyProfit + profit).toStringAsFixed(2));
    _totalProfit = double.parse((_totalProfit + profit).toStringAsFixed(2));
    if (profit >= 0) {
      _winningTrades++;
    } else {
      _losingTrades++;
    }
    final now = DateTime.now();
    _history.insert(
      0,
      ClosedTrade(
        id: pos.id,
        symbol: pos.symbol,
        type: pos.type,
        lots: pos.lots,
        openPrice: pos.openPrice,
        closePrice: closePrice,
        profit: profit,
        time:
            '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}:${now.second.toString().padLeft(2, '0')}',
      ),
    );
    if (_history.length > 60) {
      _history.removeRange(60, _history.length);
    }
  }

  void _closeAllPositions({bool stopAuto = false}) {
    setState(() {
      if (stopAuto) _autoTrading = false;
      for (final p in _openPositions) {
        _closePositionInternal(p, _livePriceMap[p.symbol] ?? p.currentPrice);
      }
      _openPositions.clear();
      _equity = _balance;
    });
    _showToast(stopAuto ? 'Emergency STOP executed.' : 'All positions closed.');
  }

  void _showToast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).clearSnackBars();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(color: Color(0xFF0A0B0E), fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFFD4AF37),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final floating = _openPositions.fold<double>(0.0, (s, p) => s + p.profit);

    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF131722),
        elevation: 0,
        title: Row(
          children: [
            Container(
              width: 30,
              height: 30,
              decoration: BoxDecoration(
                color: const Color(0xFFD4AF37),
                borderRadius: BorderRadius.circular(8),
              ),
              alignment: Alignment.center,
              child: const Text(
                'A',
                style: TextStyle(color: Color(0xFF0A0B0E), fontWeight: FontWeight.w900),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'ANWAR AI PRO',
                    style: TextStyle(
                      color: Color(0xFFD4AF37),
                      fontSize: 15,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  Text(
                    'DEMO #88492104 • Eq: \$${_equity.toStringAsFixed(2)}',
                    style: const TextStyle(color: Colors.grey, fontSize: 11),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          TextButton.icon(
            onPressed: () {
              setState(() => _autoTrading = !_autoTrading);
              _showToast(_autoTrading ? 'AI Auto Trading ON' : 'AI Auto Trading PAUSED');
            },
            icon: Icon(
              Icons.power_settings_new,
              size: 18,
              color: _autoTrading ? Colors.greenAccent : Colors.grey,
            ),
            label: Text(
              _autoTrading ? 'ON' : 'OFF',
              style: TextStyle(
                color: _autoTrading ? Colors.greenAccent : Colors.grey,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Emergency Stop',
            onPressed: () => _closeAllPositions(stopAuto: true),
            icon: const Icon(Icons.stop_circle, color: Colors.redAccent),
          ),
        ],
      ),
      body: IndexedStack(
        index: _navIndex,
        children: [
          _buildDashboardTab(floating),
          _buildChartTab(),
          _buildSignalsTab(),
          _buildTradesTab(),
          _buildSetupTab(),
        ],
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _navIndex,
        onTap: (i) => setState(() => _navIndex = i),
        type: BottomNavigationBarType.fixed,
        backgroundColor: const Color(0xFF131722),
        selectedItemColor: const Color(0xFFD4AF37),
        unselectedItemColor: Colors.grey,
        selectedFontSize: 11,
        unselectedFontSize: 10,
        items: [
          const BottomNavigationBarItem(icon: Icon(Icons.dashboard), label: 'Home'),
          const BottomNavigationBarItem(icon: Icon(Icons.candlestick_chart), label: 'Chart'),
          const BottomNavigationBarItem(icon: Icon(Icons.bolt), label: 'Signals'),
          BottomNavigationBarItem(
            icon: const Icon(Icons.layers),
            label: 'Trades(${_openPositions.length})',
          ),
          const BottomNavigationBarItem(icon: Icon(Icons.tune), label: 'Setup'),
        ],
      ),
    );
  }

  Widget _buildDashboardTab(double floating) {
    final curSig = _allSignals[_selectedSymbol] ?? _chartSignal;
    return RefreshIndicator(
      onRefresh: _refreshAllMarketData,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF1E222D), Color(0xFF131722)],
              ),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0x59D4AF37)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'EXNESS MT5 DEMO',
                      style: TextStyle(color: Colors.grey, fontSize: 11, fontWeight: FontWeight.bold),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: const Color(0x2600E676),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        curSig?.source ?? 'SYNCING...',
                        style: const TextStyle(color: Colors.greenAccent, fontSize: 10, fontWeight: FontWeight.bold),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  '\$${_balance.toStringAsFixed(2)}',
                  style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: Color(0xFFD4AF37)),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    _metricTile('Equity', '\$${_equity.toStringAsFixed(2)}', Colors.white),
                    _metricTile(
                      'Floating',
                      '${floating >= 0 ? '+' : ''}\$${floating.toStringAsFixed(2)}',
                      floating >= 0 ? Colors.greenAccent : Colors.redAccent,
                    ),
                    _metricTile(
                      'Daily P&L',
                      '${_dailyProfit >= 0 ? '+' : ''}\$${_dailyProfit.toStringAsFixed(2)}',
                      _dailyProfit >= 0 ? Colors.greenAccent : Colors.redAccent,
                    ),
                    _metricTile('Win Rate', '$_winRate%', const Color(0xFFF3E5AB)),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF059669),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: () => _executeBatchOrder(
                    symbol: _selectedSymbol,
                    side: 'BUY',
                    count: _positionsPerTrade,
                  ),
                  icon: const Icon(Icons.trending_up, size: 18),
                  label: Text(
                    'BUY $_selectedSymbol x$_positionsPerTrade',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFE11D48),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: () => _executeBatchOrder(
                    symbol: _selectedSymbol,
                    side: 'SELL',
                    count: _positionsPerTrade,
                  ),
                  icon: const Icon(Icons.trending_down, size: 18),
                  label: Text(
                    'SELL $_selectedSymbol x$_positionsPerTrade',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          const Text(
            'Live Markets (Tap to Trade / Chart)',
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Colors.white),
          ),
          const SizedBox(height: 8),
          ...kSymbols.map((meta) {
            final sig = _allSignals[meta.symbol];
            final price = _livePriceMap[meta.symbol] ?? meta.fallbackPrice;
            final signalText = sig?.signal ?? 'WAIT';
            final sigColor = signalText == 'BUY'
                ? Colors.greenAccent
                : signalText == 'SELL'
                    ? Colors.redAccent
                    : Colors.amber;
            return Card(
              color: const Color(0xFF131722),
              margin: const EdgeInsets.only(bottom: 8),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(
                  color: _selectedSymbol == meta.symbol
                      ? const Color(0xFFD4AF37)
                      : const Color(0xFF2A2E39),
                ),
              ),
              child: ListTile(
                onTap: () {
                  setState(() {
                    _selectedSymbol = meta.symbol;
                    _navIndex = 1;
                  });
                  _refreshAllMarketData();
                },
                title: Row(
                  children: [
                    Text(meta.symbol, style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: const Color(0xFF1E222D),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        '${sig?.setupQuality ?? 'WAIT'} • ${sig?.confidence ?? 50}%',
                        style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: sigColor),
                      ),
                    ),
                  ],
                ),
                subtitle: Text(
                  'EMA9: ${(sig?.ema9 ?? price).toStringAsFixed(meta.decimals)}  |  EMA50 SL: ${(sig?.sl ?? price).toStringAsFixed(meta.decimals)}',
                  style: const TextStyle(fontSize: 11, color: Colors.grey),
                ),
                trailing: Column(
                  mainAxisSize: MainAxisSize.min,
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      price.toStringAsFixed(meta.decimals),
                      style: const TextStyle(color: Color(0xFFD4AF37), fontWeight: FontWeight.w900, fontSize: 14),
                    ),
                    Text(
                      signalText,
                      style: TextStyle(color: sigColor, fontWeight: FontWeight.bold, fontSize: 11),
                    ),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildChartTab() {
    final cfg = MarketEngine.metaFor(_selectedSymbol);
    final sig = _chartSignal;
    final price = _livePriceMap[_selectedSymbol] ?? cfg.fallbackPrice;

    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: kSymbols.map((m) {
              final active = m.symbol == _selectedSymbol;
              return Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(
                  label: Text(m.symbol, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                  selected: active,
                  selectedColor: const Color(0xFFD4AF37),
                  labelStyle: TextStyle(color: active ? const Color(0xFF0A0B0E) : Colors.white),
                  onSelected: (_) {
                    setState(() {
                      _selectedSymbol = m.symbol;
                      _loadingChart = true;
                    });
                    _refreshAllMarketData();
                  },
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$_selectedSymbol  ${price.toStringAsFixed(cfg.decimals)}',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFFD4AF37)),
                ),
                Text(
                  'EMA9: ${(sig?.ema9 ?? price).toStringAsFixed(cfg.decimals)} | RSI: ${sig?.rsi ?? 50} | ${sig?.setupQuality ?? 'WAIT'}',
                  style: const TextStyle(fontSize: 11, color: Colors.grey),
                ),
              ],
            ),
            DropdownButton<String>(
              value: _selectedTimeframe,
              dropdownColor: const Color(0xFF131722),
              items: ['1m', '5m', '15m', '1h'].map((tf) {
                return DropdownMenuItem(value: tf, child: Text(tf.toUpperCase()));
              }).toList(),
              onChanged: (v) {
                if (v == null) return;
                setState(() {
                  _selectedTimeframe = v;
                  _loadingChart = true;
                });
                _refreshAllMarketData();
              },
            ),
          ],
        ),
        const SizedBox(height: 8),
        Container(
          height: 280,
          decoration: BoxDecoration(
            color: const Color(0xFF0D111A),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: const Color(0xFF2A2E39)),
          ),
          child: _loadingChart || _chartCandles.isEmpty
              ? const Center(child: CircularProgressIndicator(color: Color(0xFFD4AF37)))
              : CustomPaint(
                  painter: CandlestickPainter(
                    candles: _chartCandles,
                    sl: sig?.sl,
                    tp: sig?.tp,
                  ),
                  child: const SizedBox.expand(),
                ),
        ),
        const SizedBox(height: 10),
        if (sig != null)
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFF131722),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFF2A2E39)),
            ),
            child: Text(
              sig.rationale,
              style: const TextStyle(color: Color(0xFFF3E5AB), fontSize: 12),
            ),
          ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF059669),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                ),
                onPressed: () => _executeBatchOrder(
                  symbol: _selectedSymbol,
                  side: 'BUY',
                  count: _positionsPerTrade,
                  analysis: sig,
                ),
                child: Text('BUY x$_positionsPerTrade (${_lotSize.toStringAsFixed(2)})'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFE11D48),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                ),
                onPressed: () => _executeBatchOrder(
                  symbol: _selectedSymbol,
                  side: 'SELL',
                  count: _positionsPerTrade,
                  analysis: sig,
                ),
                child: Text('SELL x$_positionsPerTrade (${_lotSize.toStringAsFixed(2)})'),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildSignalsTab() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'A+ Multi-Pair Confluence Scanner',
              style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
            ),
            IconButton(
              onPressed: _refreshAllMarketData,
              icon: const Icon(Icons.refresh, color: Color(0xFFD4AF37)),
            ),
          ],
        ),
        const SizedBox(height: 8),
        ...kSymbols.map((meta) {
          final sig = _allSignals[meta.symbol];
          if (sig == null) {
            return Card(
              color: const Color(0xFF131722),
              child: ListTile(title: Text('${meta.symbol} loading...')),
            );
          }
          final actionSide = sig.signal == 'HOLD'
              ? (sig.direction == 'BEARISH' ? 'SELL' : 'BUY')
              : sig.signal;
          final badgeColor = sig.signal == 'BUY'
              ? Colors.greenAccent
              : sig.signal == 'SELL'
                  ? Colors.redAccent
                  : Colors.amber;
          return Card(
            color: const Color(0xFF131722),
            margin: const EdgeInsets.only(bottom: 10),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: const BorderSide(color: Color(0xFF2A2E39)),
            ),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        '${sig.symbol}  •  ${sig.price.toStringAsFixed(sig.decimals)}',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: Colors.white),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFF1E222D),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          '${sig.signal} (${sig.confidence}% • ${sig.setupQuality})',
                          style: TextStyle(color: badgeColor, fontWeight: FontWeight.bold, fontSize: 11),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'EMA9 Entry: ${sig.entry.toStringAsFixed(sig.decimals)} | EMA50 SL: ${sig.sl.toStringAsFixed(sig.decimals)} | 1:2 TP: ${sig.tp.toStringAsFixed(sig.decimals)}',
                    style: const TextStyle(fontSize: 11, color: Colors.grey),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'RSI: ${sig.rsi} • MACD: ${sig.macdHist >= 0 ? '+' : ''}${sig.macdHist.toStringAsFixed(4)}',
                          style: const TextStyle(fontSize: 11, color: Color(0xFFF3E5AB)),
                        ),
                      ),
                      ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: actionSide == 'BUY' ? const Color(0xFF059669) : const Color(0xFFE11D48),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        ),
                        onPressed: () => _executeBatchOrder(
                          symbol: sig.symbol,
                          side: actionSide,
                          count: _positionsPerTrade,
                          analysis: sig,
                        ),
                        child: Text('$actionSide x$_positionsPerTrade', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }

  Widget _buildTradesTab() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Open Positions (${_openPositions.length}/$_maxPositions)',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
            ),
            if (_openPositions.isNotEmpty)
              TextButton(
                onPressed: () => _closeAllPositions(stopAuto: false),
                child: const Text('Close All', style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold)),
              ),
          ],
        ),
        if (_openPositions.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 20),
            child: Center(
              child: Text('No open positions. Turn AUTO ON or tap BUY/SELL.', style: TextStyle(color: Colors.grey)),
            ),
          )
        else
          ..._openPositions.map((pos) {
            final cfg = MarketEngine.metaFor(pos.symbol);
            final profitColor = pos.profit >= 0 ? Colors.greenAccent : Colors.redAccent;
            return Card(
              color: const Color(0xFF131722),
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '${pos.symbol} ${pos.type} (${pos.lots.toStringAsFixed(2)})',
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                    ),
                    Text(
                      '${pos.profit >= 0 ? '+' : ''}\$${pos.profit.toStringAsFixed(2)}',
                      style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14, color: profitColor),
                    ),
                  ],
                ),
                subtitle: Text(
                  'Open: ${pos.openPrice.toStringAsFixed(cfg.decimals)} | SL: ${pos.sl.toStringAsFixed(cfg.decimals)} | TP: ${pos.tp.toStringAsFixed(cfg.decimals)}',
                  style: const TextStyle(fontSize: 11, color: Colors.grey),
                ),
                trailing: IconButton(
                  icon: const Icon(Icons.close, color: Colors.redAccent, size: 20),
                  onPressed: () {
                    setState(() {
                      _closePositionInternal(pos, _livePriceMap[pos.symbol] ?? pos.currentPrice);
                      _openPositions.remove(pos);
                      final floating = _openPositions.fold<double>(0.0, (s, p) => s + p.profit);
                      _equity = double.parse((_balance + floating).toStringAsFixed(2));
                    });
                  },
                ),
              ),
            );
          }),
        const SizedBox(height: 16),
        Text(
          'Closed Trade History (${_history.length})',
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
        ),
        const SizedBox(height: 8),
        if (_history.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 16),
            child: Center(child: Text('No closed trades yet.', style: TextStyle(color: Colors.grey))),
          )
        else
          ..._history.take(20).map((t) {
            final cfg = MarketEngine.metaFor(t.symbol);
            return Card(
              color: const Color(0xFF0D111A),
              child: ListTile(
                dense: true,
                title: Text(
                  '${t.symbol} ${t.type} (${t.lots.toStringAsFixed(2)}) • ${t.time}',
                  style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                ),
                subtitle: Text(
                  '${t.openPrice.toStringAsFixed(cfg.decimals)} → ${t.closePrice.toStringAsFixed(cfg.decimals)}',
                  style: const TextStyle(color: Colors.grey, fontSize: 11),
                ),
                trailing: Text(
                  '${t.profit >= 0 ? '+' : ''}\$${t.profit.toStringAsFixed(2)}',
                  style: TextStyle(
                    color: t.profit >= 0 ? Colors.greenAccent : Colors.redAccent,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _buildSetupTab() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        const Text(
          'EMA 9 Entry + EMA 50 SL & Account Manager',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFFD4AF37)),
        ),
        const SizedBox(height: 8),
        SwitchListTile(
          title: const Text('Auto Trading Engine'),
          subtitle: const Text('Opens A+ EMA 9 pullbacks across all pairs'),
          value: _autoTrading,
          activeColor: const Color(0xFFD4AF37),
          onChanged: (v) => setState(() => _autoTrading = v),
        ),
        SwitchListTile(
          title: const Text('Auto Lot Sizing (0.01 - 5.00)'),
          subtitle: Text('Current Lot: ${_lotSize.toStringAsFixed(2)}'),
          value: _autoLot,
          activeColor: const Color(0xFFD4AF37),
          onChanged: (v) => setState(() => _autoLot = v),
        ),
        if (!_autoLot)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Manual Lot Size: ${_lotSize.toStringAsFixed(2)}', style: const TextStyle(fontSize: 12)),
                Slider(
                  value: _lotSize,
                  min: 0.01,
                  max: 2.0,
                  divisions: 199,
                  activeColor: const Color(0xFFD4AF37),
                  onChanged: (v) => setState(() => _lotSize = double.parse(v.toStringAsFixed(2))),
                ),
              ],
            ),
          ),
        SwitchListTile(
          title: const Text('Auto SL (EMA 50) & Auto TP (1:2)'),
          subtitle: const Text('Places SL beyond EMA 50 and TP at 2x SL'),
          value: _autoSlTp,
          activeColor: const Color(0xFFD4AF37),
          onChanged: (v) => setState(() => _autoSlTp = v),
        ),
        SwitchListTile(
          title: const Text('Autonomous Account Manager'),
          subtitle: Text('Risk ${_riskPercent.toStringAsFixed(1)}% • Max Daily Loss ${_maxDailyLoss.toStringAsFixed(1)}%'),
          value: _autoManageAccount,
          activeColor: const Color(0xFFD4AF37),
          onChanged: (v) => setState(() => _autoManageAccount = v),
        ),
        SwitchListTile(
          title: const Text('Break-Even & Trailing Stop'),
          subtitle: const Text('Locks profit at 35% TP and trails at 55% TP'),
          value: _useBreakEven && _useTrailingStop,
          activeColor: const Color(0xFFD4AF37),
          onChanged: (v) => setState(() {
            _useBreakEven = v;
            _useTrailingStop = v;
          }),
        ),
        SwitchListTile(
          title: const Text('Scan All 7 Pairs Automatically'),
          subtitle: const Text('XAUUSD, BTCUSD, ETHUSD, EURUSD, GBPUSD, USDJPY, XAGUSD'),
          value: _autoScanAllPairs,
          activeColor: const Color(0xFFD4AF37),
          onChanged: (v) => setState(() => _autoScanAllPairs = v),
        ),
        const Divider(),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Simultaneous Positions per Signal: $_positionsPerTrade', style: const TextStyle(fontWeight: FontWeight.bold)),
              Slider(
                value: _positionsPerTrade.toDouble(),
                min: 1,
                max: 50,
                divisions: 49,
                activeColor: const Color(0xFFD4AF37),
                onChanged: (v) {
                  setState(() {
                    _positionsPerTrade = v.round();
                    if (_positionsPerTrade > _maxPositions) {
                      _maxPositions = _positionsPerTrade;
                    }
                  });
                },
              ),
              Text('Max Concurrent Open Positions: $_maxPositions', style: const TextStyle(fontWeight: FontWeight.bold)),
              Slider(
                value: _maxPositions.toDouble(),
                min: 1,
                max: 50,
                divisions: 49,
                activeColor: const Color(0xFFD4AF37),
                onChanged: (v) {
                  setState(() {
                    _maxPositions = v.round();
                    if (_positionsPerTrade > _maxPositions) {
                      _positionsPerTrade = _maxPositions;
                    }
                  });
                },
              ),
              Text('Minimum A+ Confidence Filter: $_minConfidence%', style: const TextStyle(fontWeight: FontWeight.bold)),
              Slider(
                value: _minConfidence.toDouble(),
                min: 70,
                max: 95,
                divisions: 25,
                activeColor: const Color(0xFFD4AF37),
                onChanged: (v) => setState(() => _minConfidence = v.round()),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        ElevatedButton.icon(
          style: ElevatedButton.styleFrom(
            backgroundColor: const Color(0xFFD4AF37),
            foregroundColor: const Color(0xFF0A0B0E),
            padding: const EdgeInsets.symmetric(vertical: 14),
          ),
          onPressed: () {
            setState(() {
              _balance = double.parse((_balance + 1000.0).toStringAsFixed(2));
              _equity = double.parse((_equity + 1000.0).toStringAsFixed(2));
            });
            _showToast('Added +\$1,000 Demo Funds');
          },
          icon: const Icon(Icons.add_circle_outline),
          label: const Text('Deposit +\$1,000 Demo Funds', style: TextStyle(fontWeight: FontWeight.bold)),
        ),
      ],
    );
  }

  Widget _metricTile(String label, String val, Color color) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 10, color: Colors.grey)),
        const SizedBox(height: 2),
        Text(val, style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: color)),
      ],
    );
  }
}

class CandlestickPainter extends CustomPainter {
  final List<Candle> candles;
  final double? sl;
  final double? tp;

  CandlestickPainter({
    required this.candles,
    required this.sl,
    required this.tp,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (candles.isEmpty) return;
    final view = candles.length > 55 ? candles.sublist(candles.length - 55) : candles;
    final closes = candles.map((c) => c.close).toList();
    final ema9All = MarketEngine.calcEma(closes, 9);
    final ema21All = MarketEngine.calcEma(closes, 21);
    final ema50All = MarketEngine.calcEma(closes, 50);

    final startOffset = candles.length - view.length;
    final ema9 = ema9All.sublist(startOffset);
    final ema21 = ema21All.sublist(startOffset);
    final ema50 = ema50All.sublist(startOffset);

    double minP = view[0].low;
    double maxP = view[0].high;
    for (int i = 0; i < view.length; i++) {
      minP = math.min(minP, math.min(view[i].low, ema50[i]));
      maxP = math.max(maxP, math.max(view[i].high, ema50[i]));
    }
    if (sl != null) {
      minP = math.min(minP, sl!);
      maxP = math.max(maxP, sl!);
    }
    if (tp != null) {
      minP = math.min(minP, tp!);
      maxP = math.max(maxP, tp!);
    }
    final pad = (maxP - minP) * 0.08;
    minP -= pad;
    maxP += pad;
    final range = math.max(1e-9, maxP - minP);

    double yFor(double price) => size.height - ((price - minP) / range) * size.height;

    final gridPaint = Paint()
      ..color = const Color(0xFF1C2130)
      ..strokeWidth = 1;
    for (int g = 1; g <= 3; g++) {
      final y = size.height * (g / 4.0);
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    final stepX = size.width / math.max(1, view.length);
    final bodyW = math.max(2.0, stepX * 0.62);

    for (int i = 0; i < view.length; i++) {
      final c = view[i];
      final bull = c.close >= c.open;
      final paint = Paint()
        ..color = bull ? const Color(0xFF10B981) : const Color(0xFFF43F5E)
        ..strokeWidth = 1.2;
      final x = i * stepX + stepX / 2;
      canvas.drawLine(Offset(x, yFor(c.high)), Offset(x, yFor(c.low)), paint);
      final top = yFor(math.max(c.open, c.close));
      final bot = yFor(math.min(c.open, c.close));
      canvas.drawRect(
        Rect.fromLTWH(x - bodyW / 2, top, bodyW, math.max(1.5, bot - top)),
        paint,
      );
    }

    void drawEma(List<double> series, Color color, double width) {
      final path = Path();
      for (int i = 0; i < series.length; i++) {
        final x = i * stepX + stepX / 2;
        final y = yFor(series[i]);
        if (i == 0) {
          path.moveTo(x, y);
        } else {
          path.lineTo(x, y);
        }
      }
      canvas.drawPath(
        path,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = width,
      );
    }

    drawEma(ema9, const Color(0xFF38BDF8), 1.6);
    drawEma(ema21, const Color(0xFFF59E0B), 1.4);
    drawEma(ema50, const Color(0xFFA855F7), 1.8);

    if (sl != null) {
      final y = yFor(sl!);
      canvas.drawLine(
        Offset(0, y),
        Offset(size.width, y),
        Paint()
          ..color = const Color(0xFFEF4444)
          ..strokeWidth = 1.2,
      );
    }
    if (tp != null) {
      final y = yFor(tp!);
      canvas.drawLine(
        Offset(0, y),
        Offset(size.width, y),
        Paint()
          ..color = const Color(0xFF10B981)
          ..strokeWidth = 1.2,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CandlestickPainter oldDelegate) => true;
}
