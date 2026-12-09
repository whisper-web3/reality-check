"use strict";
/* Node test suite for Reality Check scoring logic. Run: node test/risk.test.js */
const assert = require("node:assert");
const RC = require("../risk.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

// --- Fixtures: shaped exactly like GET /coins/markets responses. ---
// deepCalm: deep liquidity, tiny moves, mid-range vs ATH.
const deepCalm = {
  id: "fixture-deep", symbol: "deep", name: "Fixture Deep",
  current_price: 100, market_cap: 10_000_000_000, market_cap_rank: 5,
  total_volume: 2_000_000_000, // ratio 0.20 -> Deep
  high_24h: 101, low_24h: 99,   // swing 2% -> Calm
  price_change_percentage_7d_in_currency: 1.5,
  price_change_percentage_30d_in_currency: -3.0,
  ath: 130, ath_change_percentage: -23.08,
  last_updated: "2026-12-03T00:00:00.000Z"
};
// thinWild: 0.4% volume/mcap, 40% 30d move, 92% below ATH -> Wild west.
const thinWild = {
  id: "fixture-thin", symbol: "thin", name: "Fixture Thin",
  current_price: 0.50, market_cap: 50_000_000, market_cap_rank: 900,
  total_volume: 200_000, // ratio 0.004 -> Very thin
  high_24h: 0.55, low_24h: 0.46, // swing 18%
  price_change_percentage_7d_in_currency: 12.0,
  price_change_percentage_30d_in_currency: -40.0,
  ath: 6.25, ath_change_percentage: -92.0,
  last_updated: "2026-12-03T00:00:00.000Z"
};
// moderateChoppy: ratio 0.05 -> Moderate (1pt), 7d move 9% -> Choppy (1pt), ATH -50% (0pt) -> total 2 -> Choppy
const moderateChoppy = {
  id: "fixture-mid", symbol: "mid", name: "Fixture Mid",
  current_price: 10, market_cap: 1_000_000_000, market_cap_rank: 60,
  total_volume: 50_000_000,
  high_24h: 10.3, low_24h: 9.8,
  price_change_percentage_7d_in_currency: -9.0,
  price_change_percentage_30d_in_currency: 6.0,
  ath: 20, ath_change_percentage: -50.0,
  last_updated: "2026-12-03T00:00:00.000Z"
};

check("volume/mcap ratio arithmetic", () => {
  assert.strictEqual(RC.volumeToMcapRatio(200_000, 50_000_000), 0.004);
  assert.strictEqual(RC.volumeToMcapRatio(10, 0), null);
  assert.strictEqual(RC.volumeToMcapRatio(NaN, 100), null);
});

check("liquidity band boundaries", () => {
  assert.strictEqual(RC.classifyLiquidity(0.10).band, "Deep");
  assert.strictEqual(RC.classifyLiquidity(0.099).band, "Moderate");
  assert.strictEqual(RC.classifyLiquidity(0.03).band, "Moderate");
  assert.strictEqual(RC.classifyLiquidity(0.029).band, "Thin");
  assert.strictEqual(RC.classifyLiquidity(0.01).band, "Thin");
  assert.strictEqual(RC.classifyLiquidity(0.009).band, "Very thin");
  assert.strictEqual(RC.classifyLiquidity(null), null);
});

check("24h swing percentage", () => {
  assert.strictEqual(RC.swing24Pct(101, 99, 100), 2);
  assert.strictEqual(RC.swing24Pct(10, 9, 0), null);
});

check("OHLC 7d range from candle fixture", () => {
  const ohlc = [
    [1700000000000, 100, 110, 95, 105],
    [1700100000000, 105, 120, 100, 100]
  ]; // hi 120, lo 95, last close 100 -> 25%
  assert.strictEqual(RC.ohlcRangePct(ohlc), 25);
  assert.strictEqual(RC.ohlcRangePct([]), null);
  assert.strictEqual(RC.ohlcRangePct(null), null);
});

check("volatility band boundaries", () => {
  assert.strictEqual(RC.classifyVolatility(4.99).band, "Calm");
  assert.strictEqual(RC.classifyVolatility(5).band, "Choppy");
  assert.strictEqual(RC.classifyVolatility(14.99).band, "Choppy");
  assert.strictEqual(RC.classifyVolatility(15).band, "Wild");
});

check("deep + calm fixture -> Calm verdict", () => {
  const r = RC.buildReport(deepCalm, null);
  assert.strictEqual(r.liquidityBand, "Deep");
  assert.strictEqual(r.volatilityBand, "Calm");
  assert.strictEqual(r.verdict, "Calm");
  assert.strictEqual(r.points, 0);
});

check("thin + wild fixture -> Wild west verdict, reasons cite the real figures", () => {
  const r = RC.buildReport(thinWild, null);
  assert.strictEqual(r.liquidityBand, "Very thin");
  assert.strictEqual(r.volatilityBand, "Wild");
  assert.strictEqual(r.verdict, "Wild west");
  const text = r.reasons.join(" ");
  assert.ok(text.includes("0.40%"), "liquidity reason must quote the 0.40% ratio, got: " + text);
  assert.ok(text.includes("40.00%"), "volatility reason must quote the 40% move, got: " + text);
  assert.ok(text.includes("92.00%"), "ATH reason must quote 92% below ATH, got: " + text);
});

check("moderate + choppy fixture -> Choppy verdict", () => {
  const r = RC.buildReport(moderateChoppy, null);
  assert.strictEqual(r.verdict, "Choppy");
  assert.strictEqual(r.points, 2);
});

check("OHLC range can be the largest swing and drive volatility", () => {
  const r = RC.buildReport(deepCalm, [
    [1700000000000, 100, 130, 90, 100]
  ]); // range 40% despite calm % changes
  assert.strictEqual(r.range7dPct, 40);
  assert.strictEqual(r.volatilityBand, "Wild");
  assert.strictEqual(r.largestSwing.label, "7d high–low range");
});

check("missing API fields degrade honestly (no verdict, no crash)", () => {
  const sparse = { id: "x", symbol: "x", name: "X" };
  const r = RC.buildReport(sparse, null);
  assert.strictEqual(r.verdict, null);
  assert.strictEqual(r.liquidityBand, null);
  assert.deepStrictEqual(r.reasons, []);
});

console.log("\n" + passed + " tests passed.");
