"use strict";
/*
 * Reality Check — app logic.
 * Live mode: CoinGecko public API (no key). If the API is unreachable
 * or rate-limited (HTTP 429 / network failure), we fall back to a
 * clearly-labelled cached sample captured from the live API, and the
 * UI says so in a banner. Numbers are never invented in either mode.
 */
var API = "https://api.coingecko.com/api/v3";
var CACHE_SAMPLE = null; // loaded from sample-data.json (real captured API response)
var onchainCache = {}; // coinId -> Promise<onchain supply result>

var statusEl = document.getElementById("status");
var reportEl = document.getElementById("report");
var currentRequest = 0;

function setStatus(msg, isError) {
  statusEl.hidden = !msg;
  statusEl.textContent = msg || "";
  statusEl.className = "status" + (isError ? " error" : "");
}

function fmtUSD(n, decimals) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: decimals != null ? decimals : 2, maximumFractionDigits: decimals != null ? decimals : 2 });
  return "$" + n.toPrecision(4);
}
function fmtBig(n) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(2);
}
function fmtPct(n, signed) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  var v = (Math.round(n * 100) / 100).toFixed(2);
  return (signed && n > 0 ? "+" : "") + v + "%";
}
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function fetchJSON(url) {
  return fetch(url).then(function (res) {
    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  });
}

function loadSample() {
  if (CACHE_SAMPLE) return Promise.resolve(CACHE_SAMPLE);
  return fetch("sample-data.json").then(function (r) { return r.json(); }).then(function (j) {
    CACHE_SAMPLE = j;
    return j;
  });
}

function runCheck(coinId) {
  var req = ++currentRequest;
  reportEl.hidden = true;
  reportEl.innerHTML = "";
  setStatus("Pulling live data from CoinGecko for “" + coinId + "”…");
  var fetchedAt = new Date();

  var marketsUrl = API + "/coins/markets?vs_currency=usd&ids=" + encodeURIComponent(coinId) +
    "&price_change_percentage=24h,7d,30d";
  var ohlcUrl = API + "/coins/" + encodeURIComponent(coinId) + "/ohlc?vs_currency=usd&days=7";

  Promise.all([
    fetchJSON(marketsUrl),
    fetchJSON(ohlcUrl).catch(function () { return null; }) // OHLC is a bonus; markets data is the core
  ]).then(function (results) {
    if (req !== currentRequest) return;
    var markets = results[0], ohlc = results[1];
    if (!Array.isArray(markets) || markets.length === 0) {
      setStatus("CoinGecko has no coin with id “" + coinId + "”. Check the id and try again — nothing was guessed or filled in.", true);
      return;
    }
    render(window.RealityCheck.buildReport(markets[0], ohlc), {
      live: true,
      fetchedAt: fetchedAt,
      endpoints: ["GET /coins/markets?ids=" + coinId, "GET /coins/" + coinId + "/ohlc?days=7"]
    });
    setStatus("");
  }).catch(function (err) {
    if (req !== currentRequest) return;
    // Honest fallback: cached sample, clearly labelled.
    loadSample().then(function (sample) {
      if (req !== currentRequest) return;
      var entry = sample.markets.find(function (m) { return m.id === coinId; });
      if (!entry) {
        setStatus("The live CoinGecko API is unreachable right now (" + err.message + "), and “" + coinId +
          "” is not in the cached sample (SOL, JUP, BONK, PYTH). Try a preset token, or retry in a minute.", true);
        return;
      }
      var ohlc = (sample.ohlc && sample.ohlc[coinId]) || null;
      render(window.RealityCheck.buildReport(entry, ohlc), {
        live: false,
        fetchedAt: fetchedAt,
        capturedAt: sample.captured_at,
        endpoints: ["cached capture of GET /coins/markets", "cached capture of GET /coins/{id}/ohlc"]
      });
      setStatus("");
    }).catch(function () {
      setStatus("The live CoinGecko API is unreachable (" + err.message + ") and the cached sample could not be loaded. Please retry shortly.", true);
    });
  });
}

function render(r, meta) {
  var verdictClass = r.verdict === "Calm" ? "calm" : r.verdict === "Choppy" ? "choppy" : r.verdict === "Wild west" ? "wild" : "none";
  var verdictEmoji = r.verdict === "Calm" ? "🟢" : r.verdict === "Choppy" ? "🟡" : r.verdict === "Wild west" ? "🔴" : "⚪";

  var rows = [
    ["Price", fmtUSD(r.currentPrice)],
    ["Market cap", fmtBig(r.marketCap) + (r.marketCapRank ? " · rank #" + r.marketCapRank + " of all coins on CoinGecko" : "")],
    ["24h volume", fmtBig(r.totalVolume24h)],
    ["Volume ÷ market cap", r.volumeToMcapRatio === null ? "—" : fmtPct(r.volumeToMcapRatio * 100) + " → liquidity: " + r.liquidityBand],
    ["24h swing (high–low)", fmtPct(r.swing24Pct)],
    ["7d move", fmtPct(r.move7dPct, true)],
    ["30d move", fmtPct(r.move30dPct, true)],
    ["7d high–low range (OHLC)", r.range7dPct === null ? "not provided by API this time" : fmtPct(r.range7dPct)],
    ["All-time high", fmtUSD(r.ath) + (r.athChangePct === null ? "" : " · now " + fmtPct(Math.abs(r.athChangePct)) + " below it")],
    ["Onchain supply (Solana)", "Checking Solana mainnet RPC…"]
  ];

  var html = "";
  if (!meta.live) {
    html += '<div class="cached-banner">📦 CACHED SAMPLE MODE — the live API could not be reached from this browser just now, so this report uses real CoinGecko data captured at ' +
      esc(meta.capturedAt) + '. Figures are real but may be stale; reload to retry the live API.</div>';
  }
  html += '<div class="card report-card">';
  html += '<div class="report-head"><div><h2>' + esc(r.name) + ' <span class="sym">' + esc(r.symbol) + "</span></h2>" +
    '<p class="meta">Data last updated by CoinGecko: ' + esc(r.lastUpdated || "—") + " · fetched: " + esc(meta.fetchedAt.toISOString()) + "</p></div>" +
    '<div class="verdict ' + verdictClass + '">' + verdictEmoji + " " + esc(r.verdict || "Not enough data") + "</div></div>";

  html += '<table class="figures"><tbody>';
  rows.forEach(function (row) {
    var cls = row[0] === "Onchain supply (Solana)" ? ' class="onchain-value"' : "";
    html += "<tr><th>" + esc(row[0]) + "</th><td" + cls + ">" + esc(row[1]) + "</td></tr>";
  });
  html += "</tbody></table>";

  if (r.reasons.length) {
    html += '<h3>What this actually means</h3><ul class="reasons">';
    r.reasons.forEach(function (reason) { html += "<li>" + esc(reason) + "</li>"; });
    html += "</ul>";
  } else {
    html += '<p class="noreasons">CoinGecko did not provide enough figures for this coin to earn a verdict, so none is given.</p>';
  }

  html += '<p class="src">Sources: ' + meta.endpoints.map(esc).join(" · ") + ' via api.coingecko.com; onchain supply via Solana mainnet RPC (api.mainnet-beta.solana.com). Scoring: risk.js (open, auditable). This report is information, not financial advice.</p>';
  html += "</div>";
  reportEl.innerHTML = html;
  attachOnchain(r.id);
  reportEl.hidden = false;
  reportEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* Solana onchain supply row. It never changes the verdict: if RPC is
 * unreachable the row says so and the CoinGecko report stands. */
function attachOnchain(coinId) {
  var cell = reportEl.querySelector(".onchain-value");
  var SOL = window.SolanaOnchain;
  if (!cell || !SOL) return;
  var hit = onchainCache[coinId];
  if (!hit || Date.now() - hit.at > 60000) {
    hit = onchainCache[coinId] = { promise: SOL.fetchSupply(coinId), at: Date.now() };
  }
  hit.promise.then(function (result) {
    if (cell.isConnected) cell.textContent = SOL.summaryLine(result);
  });
}

document.getElementById("presets").addEventListener("click", function (e) {
  var btn = e.target.closest("button[data-id]");
  if (btn) runCheck(btn.getAttribute("data-id"));
});
document.getElementById("goBtn").addEventListener("click", function () {
  var id = document.getElementById("coinId").value.trim().toLowerCase();
  if (id) runCheck(id);
});
document.getElementById("coinId").addEventListener("keydown", function (e) {
  if (e.key === "Enter") document.getElementById("goBtn").click();
});
