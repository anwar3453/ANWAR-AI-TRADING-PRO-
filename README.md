# ANWAR AI TRADING PRO

Complete AI HFT Scalping Terminal (React + Express), MetaTrader 5 Expert Advisor (`mt5/AnwarAIScalper.mq5`), Flutter Android app (`flutter_app/`), and GitHub Actions APK builder (`.github/workflows/build-apk.yml`) bundled together in one repository.

## Features
- **EMA 9 Entry + Automatic EMA 50 Stop Loss + 1:2 Auto TP**
- **A+ Confluence Sniper Filter** (EMA 9/21/50 + MACD + RSI Sweet Spot + 5m HTF Confirmation)
- **Autonomous Account Risk Manager** (Dynamic Auto-Lot + Daily Loss Guard + Break-Even + Trailing Stop)
- **Simultaneous Multi-Position Execution** (1 to 50 positions at once)
- **Live Market Feeds**: XAUUSD, BTCUSD, ETHUSD, EURUSD, GBPUSD, USDJPY, XAGUSD

## Project Structure
- `src/` & `server.ts` — Web Trading Terminal & Live Market Engine
- `mt5/AnwarAIScalper.mq5` — MetaTrader 5 Expert Advisor
- `flutter_app/` — Flutter Mobile App Source
- `.github/workflows/build-apk.yml` — Automated Android APK Build on GitHub Actions

## Run Web Terminal Locally
```bash
npm install
npm run dev
```
