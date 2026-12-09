//+------------------------------------------------------------------+
//|                                             AnwarAIScalper.mq5   |
//|                                  Copyright 2026, ANWAR AI PRO    |
//|                                       https://www.mql5.com       |
//+------------------------------------------------------------------+
#property copyright "ANWAR AI TRADING PRO"
#property link      "https://anwar-ai-trading.pro"
#property version   "3.50"
#property strict

#include <Trade\Trade.mqh>
CTrade trade;

input group "--- EMA 9 Entry + EMA 50 SL Auto Account Manager ---"
input bool     InpAutoLot         = true;      // Auto Risk-Based Lot Size
input bool     InpAutoSlTp        = true;      // Auto SL (Beyond EMA 50) & Auto TP (1:2)
input double   InpRiskPercent     = 1.0;       // Max Account Risk % per Batch
input double   InpLotSize         = 0.10;      // Manual Lot Size (0.01 - 5.00)
input int      InpMaxPositions    = 10;        // Simultaneous Positions per Setup (1 - 50)
input int      InpStopLoss        = 18;        // Fallback Manual SL (Pips)
input int      InpTakeProfit      = 28;        // Fallback Manual TP (Pips)
input ulong    InpMagicNumber     = 888101;    // EA Magic Number
input int      InpMaxSpread       = 25;        // Max Spread Filter (Points)
input bool     InpUseBreakEven    = true;      // Enable Break-Even Lock
input int      InpTrailingPips    = 10;        // Trailing Stop (Pips)

datetime lastCandleTime = 0;
int hEma9, hEma21, hEma50, hAtr14, hRsi14, hEma9_M5, hEma21_M5;

double CalculateAutoLot(double slDist)
{
   if(!InpAutoLot) return NormalizeDouble(MathMin(5.0, MathMax(0.01, InpLotSize)), 2);
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   double tickVal = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   double tickSize = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   double minLot = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double maxLot = MathMin(5.0, SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX));
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double riskMoney = equity * (InpRiskPercent / 100.0) / MathMax(1.0, (double)InpMaxPositions);
   double lossPerLot = (slDist > 0 && tickSize > 0) ? (slDist / tickSize) * tickVal : 1000.0;
   double lot = (lossPerLot > 0) ? (riskMoney / lossPerLot) : 0.05;
   lot = MathFloor(lot / step) * step;
   return NormalizeDouble(MathMin(maxLot, MathMax(minLot, lot)), 2);
}

int OnInit()
{
   trade.SetExpertMagicNumber(InpMagicNumber);
   hEma9     = iMA(_Symbol, PERIOD_M1, 9, 0, MODE_EMA, PRICE_CLOSE);
   hEma21    = iMA(_Symbol, PERIOD_M1, 21, 0, MODE_EMA, PRICE_CLOSE);
   hEma50    = iMA(_Symbol, PERIOD_M1, 50, 0, MODE_EMA, PRICE_CLOSE);
   hAtr14    = iATR(_Symbol, PERIOD_M1, 14);
   hRsi14    = iRSI(_Symbol, PERIOD_M1, 14, PRICE_CLOSE);
   hEma9_M5  = iMA(_Symbol, PERIOD_M5, 9, 0, MODE_EMA, PRICE_CLOSE);
   hEma21_M5 = iMA(_Symbol, PERIOD_M5, 21, 0, MODE_EMA, PRICE_CLOSE);
   Print("ANWAR AI TRADING PRO EMA9-Entry / EMA50-SL EA Initialized.");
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
   lastCandleTime = currentCandleTime;

   if(CountMyPositions() > 0) return;

   double e9[], e21[], e50[], atr[], rsi[], e9_5[], e21_5[];
   ArraySetAsSeries(e9, true); ArraySetAsSeries(e21, true); ArraySetAsSeries(e50, true);
   ArraySetAsSeries(atr, true); ArraySetAsSeries(rsi, true);
   ArraySetAsSeries(e9_5, true); ArraySetAsSeries(e21_5, true);
   if(CopyBuffer(hEma9, 0, 1, 2, e9) < 2 || CopyBuffer(hEma21, 0, 1, 2, e21) < 2 ||
      CopyBuffer(hEma50, 0, 1, 2, e50) < 2 || CopyBuffer(hAtr14, 0, 1, 1, atr) < 1 ||
      CopyBuffer(hRsi14, 0, 1, 1, rsi) < 1 ||
      CopyBuffer(hEma9_M5, 0, 1, 1, e9_5) < 1 || CopyBuffer(hEma21_M5, 0, 1, 1, e21_5) < 1) return;

   double close1 = iClose(_Symbol, PERIOD_M1, 1);
   double high1  = iHigh(_Symbol, PERIOD_M1, 1);
   double low1   = iLow(_Symbol, PERIOD_M1, 1);
   double point  = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   double pip    = (_Digits == 3 || _Digits == 5) ? point * 10 : point;
   double touchZ = MathMax(atr[0] * 1.15, 6 * pip);

   bool atEma9Buy  = (low1 <= e9[0] + touchZ * 0.5 && close1 >= e9[0] - touchZ * 0.35);
   bool atEma9Sell = (high1 >= e9[0] - touchZ * 0.5 && close1 <= e9[0] + touchZ * 0.35);
   bool aPlusBuy   = (e9[0] > e21[0] && e21[0] > e50[0]) && (e9[0] > e9[1]) && atEma9Buy  && (rsi[0] >= 47 && rsi[0] <= 68) && (e9_5[0] >= e21_5[0]);
   bool aPlusSell  = (e9[0] < e21[0] && e21[0] < e50[0]) && (e9[0] < e9[1]) && atEma9Sell && (rsi[0] <= 53 && rsi[0] >= 32) && (e9_5[0] <= e21_5[0]);

   double buffer = MathMax(atr[0] * 0.45, 4 * pip);
   if(aPlusBuy)
   {
      double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      double sl  = InpAutoSlTp ? NormalizeDouble(MathMin(ask - 8 * pip, e50[0] - buffer), _Digits) : NormalizeDouble(ask - InpStopLoss * pip, _Digits);
      double slDist = MathAbs(ask - sl);
      double tp  = InpAutoSlTp ? NormalizeDouble(ask + slDist * 2.0, _Digits) : NormalizeDouble(ask + InpTakeProfit * pip, _Digits);
      double lotsToUse = CalculateAutoLot(slDist);
      for(int i = 0; i < InpMaxPositions; i++)
         trade.Buy(lotsToUse, _Symbol, ask, sl, tp, "ANWAR EMA9 BUY #" + IntegerToString((long)currentCandleTime));
   }
   else if(aPlusSell)
   {
      double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      double sl  = InpAutoSlTp ? NormalizeDouble(MathMax(bid + 8 * pip, e50[0] + buffer), _Digits) : NormalizeDouble(bid + InpStopLoss * pip, _Digits);
      double slDist = MathAbs(sl - bid);
      double tp  = InpAutoSlTp ? NormalizeDouble(bid - slDist * 2.0, _Digits) : NormalizeDouble(bid - InpTakeProfit * pip, _Digits);
      double lotsToUse = CalculateAutoLot(slDist);
      for(int i = 0; i < InpMaxPositions; i++)
         trade.Sell(lotsToUse, _Symbol, bid, sl, tp, "ANWAR EMA9 SELL #" + IntegerToString((long)currentCandleTime));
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
            else if(bid - openP >= InpTrailingPips * 1.5 * pip && curSL < bid - InpTrailingPips * pip)
               trade.PositionModify(ticket, bid - InpTrailingPips * pip, curTP);
         }
         else if(type == POSITION_TYPE_SELL)
         {
            double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
            if(InpUseBreakEven && openP - ask >= InpTrailingPips * pip && (curSL > openP || curSL == 0))
               trade.PositionModify(ticket, openP - pip, curTP);
            else if(openP - ask >= InpTrailingPips * 1.5 * pip && curSL > ask + InpTrailingPips * pip)
               trade.PositionModify(ticket, ask + InpTrailingPips * pip, curTP);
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
