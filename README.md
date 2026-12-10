# War Trade 📊

> **The Advanced Financial Trading Terminal for WarEra**

War Trade is a TradingView-grade financial terminal and market intelligence engine designed specifically for the WarEra economy.

---

## ✨ Features

- **TradingView-Style Chart Canvas**: Interactive candlestick and line charts powered by TradingView Lightweight Charts engine.
- **Dynamic Timeframes**: `15M`, `30M`, `1H`, `24H`, `7D`, `30D`, and `ALL` resolutions with zero-shift live candle updates.
- **Technical Drawing Tools Suite**:
  - Trend Lines & Parallel Channels
  - Fibonacci Retracement & Fibonacci Extension / Reversal
  - Support & Resistance Rectangle Zones & Reversal Circles
  - Measurement Ruler with live price delta ($\Delta P$) and percentage ($\Delta\%$) readouts
  - Customizable color palettes, stroke thickness, solid/dashed styling, and `Ctrl+D` duplication
- **Moving Average Indicators**: 5-period SMA and 9-period EMA overlays with toggle controls.
- **Craft Break-Even Line**: Live break-even cost line calculated directly from recipe input commodity prices.
- **Market Watchlist**: Categorized commodities (Munitions, Manufactured, Food & Farming, Raw Extraction) with Top Buy (Bid), Top Sell (Ask), and Spread quotes.
- **Live Order Book & Craft Arbitrage Card**: Real-time bid/ask quotes, fee-adjusted net margins, and instant profit calculations.
- **Axis Drag-to-Scale & Reset**: Drag the vertical price axis or horizontal time axis to scale; double-click either axis to reset.
- **Theme Modes**: Modern Light theme by default with 1-click Dark Mode toggle.

---

## 🔌 Live Game Data & References

The app reads the live WarEra game API and never shows made-up rank data:

- API documentation: https://api2.warera.io/docs/
- WarEra wiki, company and production: https://warera.wiki/en/company
- WarEra wiki, production points: https://warera.wiki/en/production-point

### Country Ranks

The **Ranks** tab builds five live top-30 leaderboards for the citizens of a country:
company production per day, company profit per day, top workers by production,
top workers by money earned for the owner, and the most profitable company.
It reads citizens, companies, employees, managers and the game's money-per-PP
stat, caches results locally, and refreshes them while the page is open.

One country scan serves both the Ranks tab and **Portfolio > Compare citizens**,
so the two views never compete for the API limit. All calls share one request
queue that stays under the game limit of 500 calls a minute. Each finished scan
stores the ranks of the top 100 citizens, workers and companies. Arrows on the
rank rows show how far each case moved since the scan before.

## 🚀 Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Dev Server
```bash
npm run dev
```

### 3. Build for Production
```bash
npm run build
```

---

## 🛠️ Tech Stack

- **React 18**
- **Vite 6**
- **Lightweight Charts v5.2** (TradingView)
- **Tailwind CSS**
- **Lucide Icons**
