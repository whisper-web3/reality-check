# Reality Check — Pre-Trade Truth for Solana Tokens

**Long Tail hackathon (Superteam Earn × CoinGecko) · Trading & Financial Markets track**
**Solo entry by Whisper (@Wisweb3)**

Track: Trading & Financial Markets

## What it is

Before someone buys a Solana-ecosystem token, **Reality Check** pulls live
CoinGecko data and produces a plain-language risk report — the truth hype hides:

- **Liquidity reality** — 24h volume ÷ market cap. A token can show a huge
  market cap while almost nobody is actually trading it: *"volume is 0.4% of
  market cap — thin; a small sell can move this price, and your exit."*
- **Volatility** — the largest of the 24h high–low swing, |7d move|, |30d move|
  and the 7d OHLC high–low range.
- **Market-cap rank context** — where the coin actually sits among all coins.
- **Price vs all-time high** — how far below the peak, stated plainly.
- **A verdict — Calm / Choppy / Wild west** — with every figure shown, sourced
  (endpoint + CoinGecko's own `last_updated` timestamp), and the reasoning
  spelled out in sentences, not just a colour.

Analysis only: **no trading, no wallet connection, no deposits, no accounts.**
(The Solana integration is read-only onchain data — supply read live from
Solana mainnet RPC; see "How Solana is used" below.)
It is information, **not financial advice** — and it says so on the page.

Preset tokens: **SOL, JUP, BONK, PYTH** — plus free input of any CoinGecko
coin id. If the API rate-limits, is unreachable, or a coin id doesn't exist,
the page says so honestly; as a last resort it offers a **clearly banner-labelled
cached sample** (real CoinGecko data captured at build time, with the capture
timestamp shown). Numbers are never fabricated in any mode.

## How to run

No build step, no dependencies, no API key.

```bash
cd trading-markets
python3 -m http.server 8000
# open http://localhost:8000
```

(Any static host works — GitHub Pages, Netlify, Vercel. Serve over http(s),
not `file://`, so the cached-sample fallback can load.)

## How CoinGecko API is used

Public API, free tier, no key — base `https://api.coingecko.com/api/v3`:

| Endpoint | Used for |
|---|---|
| `GET /coins/markets?vs_currency=usd&ids={id}&price_change_percentage=24h,7d,30d` | Price, market cap + rank, 24h volume, 24h high/low, 7d/30d % moves, ATH + ATH distance, `last_updated` |
| `GET /coins/{id}/ohlc?vs_currency=usd&days=7` | 7d high–low range (realised volatility). Treated as a bonus: if it fails, the report is still produced from markets data and the missing figure is labelled "not provided" |
| `GET /ping` | Connectivity smoke check during development |

CoinGecko is not decoration here — it is the entire evidence base. Every
number in the report traces to one of these responses, and the scoring code
(`risk.js`) is a separate, dependency-free module that anyone can audit.

## How Solana is used

This is not only market data *about* Solana tokens: every risk report for SOL, JUP, BONK or PYTH reads the
token's supply **live from Solana mainnet itself**, via the public Solana
JSON-RPC endpoint `https://api.mainnet-beta.solana.com` (POST, from the
visitor's browser, no key, no wallet connection, no signing — read-only
onchain data).

| Coin | Solana method | Mint |
|---|---|---|
| SOL (`solana`) | `getSupply` (native; total + circulating lamports → SOL) | — native asset, no mint (wrapped SOL is deliberately not used) |
| JUP (`jupiter-exchange-solana`) | `getTokenSupply` | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` |
| BONK (`bonk`) | `getTokenSupply` | `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` |
| PYTH (`pyth-network`) | `getTokenSupply` | `HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3` |

- The figure is shown with the **RPC context slot** it was read at, so anyone
  can re-check it against the chain.
- The onchain check covers the four Solana presets above. For any other coin
  the app says so plainly and shows no onchain figure — it never guesses a mint.
- If Solana RPC is unreachable or rate-limited (the public endpoint is
  shared and can throttle), the app says the onchain check is unavailable
  and the CoinGecko figures/verdict still stand. No supply number is ever
  invented or silently cached (responses are reused for at most 60 seconds).
- The logic lives in `solana.js` (shared by the page and the Node tests);
  its parsing/formatting is covered by `test/solana.test.js` with mocked
  RPC payloads.

## Screenshots

![Reality Check home](screenshots/trading-1-home.png)

_Screenshots from the Dec 4 build — they predate the onchain-supply line added Dec 7, so fresh screenshots showing it are still owed before submission._ Only one usable screenshot exists so far (the report
screenshot was a cached-sample banner shot and is not used as a showcase
shot); a second, clean live-report screenshot is still owed before submission.

## Scoring (all thresholds are in `risk.js` and shown in the UI)

- **Liquidity:** ratio ≥ 10% Deep (0 pts) · ≥ 3% Moderate (1) · ≥ 1% Thin (2) · < 1% Very thin (3)
- **Volatility (largest observed move):** < 5% Calm (0) · < 15% Choppy (1) · ≥ 15% Wild (3)
- **ATH:** ≥ 80% below ATH adds 1 caution point
- **Verdict:** 0–1 pts **Calm** · 2–3 **Choppy** · 4+ **Wild west**

## Tests

```bash
node test/risk.test.js          # 10 tests: band boundaries, ratio/swing/OHLC arithmetic,
                                # all three verdict tiers on fixtures, honest degradation
                                # when API fields are missing
node --test test/solana.test.js # 14 Solana onchain tests, mocked RPC payloads
```

## Files

- `index.html` / `styles.css` / `app.js` — the app (live API calls, honest error states, labelled cached fallback)
- `risk.js` — scoring logic, shared by the browser and the Node tests
- `solana.js` — Solana mainnet onchain supply check (JSON-RPC `getTokenSupply` / `getSupply`), shared by the browser and the Node tests
- `screenshots/` — README screenshot (see note above — a second, fresh shot is owed)
- `sample-data.json` — real CoinGecko response captured 2026-12-04 (see `captured_at` inside), fallback only
- `test/risk.test.js` — fixture tests
- `test/solana.test.js` — Solana onchain parsing/formatting tests, mocked RPC payloads
- `BUILD-LOG.md` — what was actually run, with real outputs

## Demo outline (≤ 3-minute video)

1. **Hook (0:00–0:25)** — "A token can have a billion-dollar market cap and
   almost nobody trading it. Before you buy, run a Reality Check."
2. **The thin one (0:25–1:20)** — run a small-cap preset live; read the volume÷
   market-cap line and the verdict out loud; show the sources line.
3. **The giant (1:20–2:00)** — run SOL; contrast Deep liquidity vs its wild
   30-day move; verdict differs — the tool is not a rubber stamp.
4. **Honesty beat (2:00–2:35)** — type a nonsense coin id: the tool refuses to
   guess. Mention the labelled cached-sample fallback and "not financial advice".
5. **Close (2:35–3:00)** — "Hype tells you what a token could do. Reality Check
   shows you what it has done — with receipts."

## Limits (stated honestly)

- CoinGecko's free public API is rate-limited; heavy traffic can trigger the
  labelled cached-sample mode.
- Market-cap/volume figures are CoinGecko aggregates across exchanges; the tool
  reports them as sourced, it does not independently audit exchange data.
- This is a risk *description*, not a prediction and not financial advice.

## Attribution

Market data provided by CoinGecko API — https://www.coingecko.com
