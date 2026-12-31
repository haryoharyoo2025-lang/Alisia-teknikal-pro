# ANALISA TECHNICAL PRO

Professional-style technical charting workspace for Indonesian equities (BEI).

## Current build

- Responsive dark trading-terminal layout
- Candlestick OHLC chart powered by TradingView Lightweight Charts
- Timeframe selector (1D, 1W, 1M, 1H, 15m, 5m)
- Volume histogram
- SMA/MA, EMA, Bollinger Bands and VWAP overlays
- RSI, MACD and Stochastic panels
- Technical snapshot and rule-based indicator insight
- Issuer directory (third-party CC0 list, 863 symbols; not a guaranteed complete official IDX directory) and symbol search
- CSV OHLCV import
- Configurable JSON market-data endpoint and optional Yahoo Finance Cloudflare Worker adapter

## Important: market-data status

The app no longer generates synthetic/demo candles. Without a working market-data endpoint it displays **NO DATA** and does not calculate signals from fabricated prices.

This repository includes an optional Cloudflare Worker adapter at `cloudflare-worker/market-data.js`. It requests Yahoo Finance chart history for Indonesian tickers (`.JK`) and normalizes OHLCV. Yahoo data may be delayed, may be incomplete, can be rate-limited, and is not an official IDX real-time feed. Do not use it as an execution-grade real-time source.

### Connect the optional Yahoo Finance adapter

1. Sign in to Cloudflare and open **Workers & Pages**.
2. Create a Worker named `analisa-market-data`.
3. Paste the contents of `cloudflare-worker/market-data.js` and deploy.
4. Copy the Worker URL (for example, `https://analisa-market-data.<your-subdomain>.workers.dev`).
5. In the app open **Data Feed**, enter that URL, then save.
6. Test a ticker such as `BBCA`. The app should show the data source and the delayed-data label.

The Worker is a community adapter to Yahoo Finance, not an official or guaranteed service. For reliable real-time IDX data, obtain a display license/subscription from IDX or an authorized redistributor and connect its API through a secure backend. IDX describes real-time, delayed, and end-of-day market-data products at https://www.idx.id/id/produk/layanan-data-bei/.

A custom provider endpoint should accept `symbol` and `interval` query parameters and return:

```json
{
  "candles": [
    {
      "time": 1798675200,
      "open": 350,
      "high": 360,
      "low": 345,
      "close": 355,
      "volume": 1250000
    }
  ]
}
```

Use Unix timestamps in seconds or date strings in `time`. The endpoint must permit browser CORS requests. Keep provider API secrets on a backend/server; do not put private API keys in this static frontend.

CSV import expects headers: `time,open,high,low,close,volume`.

## Run locally

Open `index.html` in a modern browser with internet access (the chart library and issuer directory are loaded online). For real OHLCV, deploy the Worker adapter or connect a licensed market-data API. For a local web server:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Publish with GitHub Pages

1. Open repository **Settings → Pages**.
2. Under Build and deployment, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then Save.
4. Wait for the Pages deployment workflow to complete.

## Next engineering steps

- Add a secure backend adapter for a licensed BEI market-data provider.
- Add validated exchange calendar/session handling and delayed/live feed labels.
- Add server-side caching, reconnect/backoff, and feed health monitoring.
- Add drawing tools, saved layouts, multi-chart layouts, alerts and backtesting.
- Add automated tests for indicator calculations and feed normalization.

## Disclaimer

For research and education only. Rule-based labels are not personalized investment advice. Verify data quality and trading decisions independently.
