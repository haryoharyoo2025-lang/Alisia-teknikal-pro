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
- Demo watchlist and symbol search
- CSV OHLCV import
- Configurable JSON market-data endpoint

## Important: market-data status

The initial app runs in **simulation mode** until a real data provider is connected. Simulated candles are generated locally for interface testing and are not live BEI prices. This repository does not contain an exchange feed, broker credentials, or licensed real-time data access.

To connect a provider, open **Data Feed** and enter an endpoint that accepts `symbol` and `interval` query parameters and returns:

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

Open `index.html` in a modern browser with internet access (the chart library is loaded from a CDN). For a local web server:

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
