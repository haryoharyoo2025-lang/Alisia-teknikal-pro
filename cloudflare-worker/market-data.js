/**
 * ANALISA TECHNICAL PRO - Yahoo Finance chart adapter
 * Deploy as a Cloudflare Worker. Endpoint:
 *   GET /?symbol=BBCA&interval=1D
 * Returns normalized OHLCV. Yahoo data can be delayed and is NOT official IDX real-time data.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};
const INTERVALS = {
  "1D": { interval: "1d", range: "2y", ttl: 900 },
  "1W": { interval: "1wk", range: "5y", ttl: 3600 },
  "1M": { interval: "1mo", range: "10y", ttl: 21600 },
  "1H": { interval: "60m", range: "730d", ttl: 300 },
  "15m": { interval: "15m", range: "60d", ttl: 120 },
  "5m": { interval: "5m", range: "5d", ttl: 60 }
};
function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" }
  });
}
export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (request.method !== "GET") return reply({ error: "Method not allowed" }, 405);
    const url = new URL(request.url);
    const symbol = (url.searchParams.get("symbol") || "").toUpperCase();
    const tf = url.searchParams.get("interval") || "1D";
    const cfg = INTERVALS[tf];
    if (!/^[A-Z0-9]{1,6}$/.test(symbol)) return reply({ error: "Kode emiten tidak valid; gunakan 1–6 huruf/angka, contoh BBCA" }, 400);
    if (url.searchParams.get("type") === "fundamentals") {
      const modules = [
        "price", "summaryDetail", "defaultKeyStatistics", "financialData",
        "incomeStatementHistory", "balanceSheetHistory", "cashflowStatementHistory",
        "incomeStatementHistoryQuarterly", "balanceSheetHistoryQuarterly",
        "cashflowStatementHistoryQuarterly", "assetProfile"
      ];
      const target = new URL("https://query1.finance.yahoo.com/v10/finance/quoteSummary/" + symbol + ".JK");
      target.searchParams.set("modules", modules.join(","));
      try {
        const upstream = await fetch(target.toString(), {
          headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
          cf: { cacheTtl: 21600, cacheEverything: true }
        });
        if (!upstream.ok) return reply({ error: "Yahoo Finance quoteSummary menolak permintaan", providerStatus: upstream.status, source: "YAHOO FINANCE" }, 502);
        const payload = await upstream.json();
        const result = payload?.quoteSummary?.result?.[0];
        if (!result) return reply({ error: payload?.quoteSummary?.error?.description || "Laporan fundamental emiten tidak tersedia dari Yahoo Finance", source: "YAHOO FINANCE" }, 404);
        return reply({ symbol, source: "YAHOO FINANCE", delayed: true, retrievedAt: new Date().toISOString(), data: payload });
      } catch (error) {
        return reply({ error: "Gagal mengambil data fundamental dari Yahoo Finance", detail: String(error?.message || error) }, 502);
      }
    }
    if (!cfg) return reply({ error: "Timeframe tidak didukung" }, 400);
    const target = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + symbol + ".JK");
    target.searchParams.set("range", cfg.range);
    target.searchParams.set("interval", cfg.interval);
    target.searchParams.set("events", "div,splits");
    try {
      const upstream = await fetch(target.toString(), {
        headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
        cf: { cacheTtl: cfg.ttl, cacheEverything: true }
      });
      if (!upstream.ok) return reply({ error: "Penyedia data menolak permintaan", providerStatus: upstream.status }, 502);
      const payload = await upstream.json();
      const result = payload?.chart?.result?.[0];
      if (!result) return reply({ error: payload?.chart?.error?.description || "Data emiten tidak tersedia dari Yahoo Finance" }, 404);
      const q = result.indicators?.quote?.[0] || {};
      // Normalize, validate, sort and deduplicate timestamps before sending OHLCV.
      const byTime = new Map();
      (result.timestamp || []).forEach((rawTime, i) => {
        const candle = {
          time: Number(rawTime),
          open: Number(q.open?.[i]),
          high: Number(q.high?.[i]),
          low: Number(q.low?.[i]),
          close: Number(q.close?.[i]),
          volume: Number(q.volume?.[i] ?? 0)
        };
        const values = [candle.open, candle.high, candle.low, candle.close, candle.volume];
        if (!Number.isFinite(candle.time) || candle.time <= 0 ||
            !values.every(Number.isFinite) ||
            candle.open <= 0 || candle.high <= 0 || candle.low <= 0 ||
            candle.close <= 0 || candle.volume < 0 ||
            candle.high < Math.max(candle.open, candle.close, candle.low) ||
            candle.low > Math.min(candle.open, candle.close, candle.high)) return;
        byTime.set(candle.time, candle);
      });
      const candles = [...byTime.values()].sort((a, b) => a.time - b.time);
      if (candles.length < 2) return reply({ error: "Penyedia tidak mengembalikan cukup candle OHLCV valid" }, 404);
      return reply({
        symbol,
        interval: tf,
        currency: result.meta?.currency || "IDR",
        exchange: result.meta?.exchangeName || "JKT",
        source: "YAHOO FINANCE",
        delayed: true,
        asOf: candles[candles.length - 1].time,
        candles
      });
    } catch (error) {
      return reply({ error: "Gagal mengambil data dari Yahoo Finance", detail: String(error?.message || error) }, 502);
    }
  }
};
