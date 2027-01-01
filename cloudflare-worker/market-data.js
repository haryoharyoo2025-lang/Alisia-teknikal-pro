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
      // Yahoo quoteSummary masih dipakai untuk harga, profil, dan rasio ringkas.
      // Laporan keuangan diambil dari fundamentals-timeseries karena statement
      // modules quoteSummary sudah sering kosong untuk emiten IDX.
      const modules = ["price", "summaryDetail", "defaultKeyStatistics", "financialData", "assetProfile"];
      const now = Math.floor(Date.now() / 1000);
      const items = [
        "TotalRevenue", "GrossProfit", "OperatingIncome", "NetIncome",
        "NetIncomeCommonStockholders", "BasicEPS", "DilutedEPS",
        "TotalAssets", "TotalLiabilitiesNetMinorityInterest", "StockholdersEquity",
        "CashAndCashEquivalents", "CurrentAssets", "CurrentLiabilities",
        "TotalDebt", "OrdinarySharesNumber", "OperatingCashFlow",
        "CapitalExpenditure", "FreeCashFlow"
      ];
      const types = [
        ...items.map(x => "annual" + x),
        ...items.map(x => "quarterly" + x),
        ...["TotalRevenue", "GrossProfit", "OperatingIncome", "NetIncome",
          "NetIncomeCommonStockholders", "BasicEPS", "DilutedEPS",
          "OperatingCashFlow", "CapitalExpenditure", "FreeCashFlow"].map(x => "trailing" + x)
      ];
      const summaryUrl = new URL("https://query1.finance.yahoo.com/v10/finance/quoteSummary/" + symbol + ".JK");
      summaryUrl.searchParams.set("modules", modules.join(","));
      const timeseriesUrl = new URL("https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/" + symbol + ".JK");
      timeseriesUrl.searchParams.set("type", types.join(","));
      timeseriesUrl.searchParams.set("period1", String(now - 6 * 365 * 86400));
      timeseriesUrl.searchParams.set("period2", String(now + 86400));
      timeseriesUrl.searchParams.set("merge", "false");
      timeseriesUrl.searchParams.set("padTimeSeries", "false");
      const headers = { "User-Agent": "Mozilla/5.0", "Accept": "application/json" };
      try {
        const [summaryResult, statementsResult] = await Promise.allSettled([
          fetch(summaryUrl.toString(), { headers, cf: { cacheTtl: 21600, cacheEverything: true } }),
          fetch(timeseriesUrl.toString(), { headers, cf: { cacheTtl: 21600, cacheEverything: true } })
        ]);
        let summary = { quoteSummary: { result: [{}] } };
        let statements = null;
        if (summaryResult.status === "fulfilled" && summaryResult.value.ok) {
          const candidate = await summaryResult.value.json();
          if (candidate?.quoteSummary?.result?.[0]) summary = candidate;
        }
        if (statementsResult.status === "fulfilled" && statementsResult.value.ok) {
          const candidate = await statementsResult.value.json();
          if (Array.isArray(candidate?.timeseries?.result) && candidate.timeseries.result.length) statements = candidate;
        }
        if (!statements && !summary.quoteSummary.result[0]?.price) {
          return reply({ error: "Data fundamental gratis tidak tersedia untuk emiten ini dari Yahoo Finance", source: "YAHOO FINANCE" }, 404);
        }
        const data = { ...summary, timeseries: statements?.timeseries || { result: [] } };
        return reply({
          symbol, source: "YAHOO FINANCE FUNDAMENTALS-TIMESERIES",
          delayed: true, retrievedAt: new Date().toISOString(),
          data, coverage: { statements: !!statements, quoteSummary: !!summary.quoteSummary.result[0]?.price }
        });
      } catch (error) {
        return reply({ error: "Gagal mengambil data fundamental gratis dari Yahoo Finance", detail: String(error?.message || error) }, 502);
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
