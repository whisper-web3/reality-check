/*
 * Reality Check — risk-scoring logic.
 * Pure functions, no I/O. Loaded by the browser (window.RealityCheck)
 * and by the Node test suite (module.exports).
 *
 * Every threshold is documented here and shown to the user in the UI.
 * Nothing is estimated: inputs are raw CoinGecko figures, outputs are
 * arithmetic on those figures.
 */
(function (global) {
  "use strict";

  // 24h traded volume as a share of market cap.
  function volumeToMcapRatio(totalVolume, marketCap) {
    if (!isFinite(totalVolume) || !isFinite(marketCap) || marketCap <= 0) return null;
    return totalVolume / marketCap;
  }

  // Liquidity bands, by volume/market-cap ratio.
  // >= 10% Deep · >= 3% Moderate · >= 1% Thin · < 1% Very thin
  function classifyLiquidity(ratio) {
    if (ratio === null || ratio === undefined || !isFinite(ratio)) return null;
    if (ratio >= 0.10) return { band: "Deep", points: 0 };
    if (ratio >= 0.03) return { band: "Moderate", points: 1 };
    if (ratio >= 0.01) return { band: "Thin", points: 2 };
    return { band: "Very thin", points: 3 };
  }

  // Intraday swing: (24h high − 24h low) as % of current price.
  function swing24Pct(high24h, low24h, currentPrice) {
    if (!isFinite(high24h) || !isFinite(low24h) || !isFinite(currentPrice) || currentPrice <= 0) return null;
    return ((high24h - low24h) / currentPrice) * 100;
  }

  // Realised range over an OHLC series: (max high − min low) / last close, %.
  function ohlcRangePct(ohlc) {
    if (!Array.isArray(ohlc) || ohlc.length === 0) return null;
    var hi = -Infinity, lo = Infinity, lastClose = null;
    for (var i = 0; i < ohlc.length; i++) {
      var c = ohlc[i];
      if (!Array.isArray(c) || c.length < 5) return null;
      if (c[2] > hi) hi = c[2];
      if (c[3] < lo) lo = c[3];
      lastClose = c[4];
    }
    if (!isFinite(hi) || !isFinite(lo) || !lastClose) return null;
    return ((hi - lo) / lastClose) * 100;
  }

  // Volatility: the largest of the observed moves. Bands:
  // < 5% Calm · < 15% Choppy · >= 15% Wild
  function classifyVolatility(largestSwingPct) {
    if (largestSwingPct === null || largestSwingPct === undefined || !isFinite(largestSwingPct)) return null;
    if (largestSwingPct < 5) return { band: "Calm", points: 0 };
    if (largestSwingPct < 15) return { band: "Choppy", points: 1 };
    return { band: "Wild", points: 3 };
  }

  function pct(n) {
    return (Math.round(n * 100) / 100).toFixed(2) + "%";
  }

  /*
   * market: one object from GET /coins/markets (vs_currency=usd,
   * price_change_percentage=24h,7d,30d).
   * ohlc7d: optional array from GET /coins/{id}/ohlc?days=7 (may be null).
   * Returns a report object; any figure the API did not provide is null
   * and the corresponding reason is simply not claimed.
   */
  function buildReport(market, ohlc7d) {
    var reasons = [];

    var ratio = volumeToMcapRatio(market.total_volume, market.market_cap);
    var liquidity = classifyLiquidity(ratio);
    if (liquidity) {
      var ratioPct = ratio * 100;
      if (liquidity.band === "Deep") {
        reasons.push("Liquidity: 24h volume is " + pct(ratioPct) + " of market cap — deep. Normal-sized trades should not shove the price around.");
      } else if (liquidity.band === "Moderate") {
        reasons.push("Liquidity: 24h volume is " + pct(ratioPct) + " of market cap — moderate. Fine for small buys; large orders can move the price.");
      } else if (liquidity.band === "Thin") {
        reasons.push("Liquidity: 24h volume is only " + pct(ratioPct) + " of market cap — thin. Even a modest sell can move this price.");
      } else {
        reasons.push("Liquidity: 24h volume is only " + pct(ratioPct) + " of market cap — very thin. A small sell can move this price hard. Getting out may cost far more than getting in.");
      }
    }

    var swing = swing24Pct(market.high_24h, market.low_24h, market.current_price);
    var move7 = isFinite(market.price_change_percentage_7d_in_currency)
      ? Math.abs(market.price_change_percentage_7d_in_currency) : null;
    var move30 = isFinite(market.price_change_percentage_30d_in_currency)
      ? Math.abs(market.price_change_percentage_30d_in_currency) : null;
    var range7 = ohlcRangePct(ohlc7d);

    var candidates = [];
    if (swing !== null) candidates.push({ label: "24h high–low swing", value: swing });
    if (move7 !== null) candidates.push({ label: "7d price move", value: move7 });
    if (move30 !== null) candidates.push({ label: "30d price move", value: move30 });
    if (range7 !== null) candidates.push({ label: "7d high–low range", value: range7 });
    var largest = null;
    candidates.forEach(function (c) { if (largest === null || c.value > largest.value) largest = c; });
    var volatility = largest ? classifyVolatility(largest.value) : null;
    if (volatility && largest) {
      reasons.push("Volatility: the largest recent move is the " + largest.label + " at " + pct(largest.value) +
        " — " + volatility.band.toLowerCase() + ". Size any position for a move at least that big again.");
    }

    var athDistancePct = isFinite(market.ath_change_percentage) ? market.ath_change_percentage : null;
    var athPoints = 0;
    if (athDistancePct !== null) {
      if (athDistancePct <= -80) {
        athPoints = 1;
        reasons.push("All-time high: price is " + pct(Math.abs(athDistancePct)) + " below its all-time high of $" + market.ath +
          ". A long way down from the peak — either a discount or a story that ended. The chart alone cannot tell you which.");
      } else if (athDistancePct >= -10) {
        reasons.push("All-time high: price is within " + pct(Math.abs(athDistancePct)) + " of its all-time high ($" + market.ath +
          "). Buying near the top means your upside story needs the price to go where it has never been.");
      } else {
        reasons.push("All-time high: price is " + pct(Math.abs(athDistancePct)) + " below its all-time high ($" + market.ath + ").");
      }
    }

    var totalPoints = (liquidity ? liquidity.points : 0) + (volatility ? volatility.points : 0) + athPoints;
    var verdict;
    if (!liquidity && !volatility) verdict = null;
    else if (totalPoints <= 1) verdict = "Calm";
    else if (totalPoints <= 3) verdict = "Choppy";
    else verdict = "Wild west";

    return {
      id: market.id,
      symbol: (market.symbol || "").toUpperCase(),
      name: market.name,
      currentPrice: market.current_price,
      marketCap: market.market_cap,
      marketCapRank: market.market_cap_rank,
      totalVolume24h: market.total_volume,
      volumeToMcapRatio: ratio,
      liquidityBand: liquidity ? liquidity.band : null,
      swing24Pct: swing,
      move7dPct: isFinite(market.price_change_percentage_7d_in_currency) ? market.price_change_percentage_7d_in_currency : null,
      move30dPct: isFinite(market.price_change_percentage_30d_in_currency) ? market.price_change_percentage_30d_in_currency : null,
      range7dPct: range7,
      largestSwing: largest,
      volatilityBand: volatility ? volatility.band : null,
      ath: market.ath,
      athChangePct: athDistancePct,
      points: totalPoints,
      verdict: verdict,
      reasons: reasons,
      lastUpdated: market.last_updated || null
    };
  }

  var api = {
    volumeToMcapRatio: volumeToMcapRatio,
    classifyLiquidity: classifyLiquidity,
    swing24Pct: swing24Pct,
    ohlcRangePct: ohlcRangePct,
    classifyVolatility: classifyVolatility,
    buildReport: buildReport
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RealityCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
