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
    if (!/^[A-Z0-9]{4}$/.test(symbol)) return reply({ error: "Kode emiten harus 4 karakter, contoh BBCA" }, 400);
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
      const candles = (result.timestamp || []).map((time, i) => ({
        time,
        open: q.open?.[i],
        high: q.high?.[i],
        low: q.low?.[i],
        close: q.close?.[i],
        volume: q.volume?.[i] || 0
      })).filter(c => [c.open, c.high, c.low, c.close].every(v => Number.isFinite(v)));
      if (!candles.length) return reply({ error: "Penyedia tidak mengembalikan candle valid" }, 404);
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
