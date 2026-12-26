# Trade4Life: product blueprint

## The idea in one line
A free trading desk that reads charts, explains markets from real numbers, and **keeps score of its own calls**.

Most "AI trading" sites sound certain and never show their misses. Trade4Life does the opposite: every read states
what would prove it wrong, is saved, and is later graded against what the market actually did.

No system can reliably predict prices. "Accurate" here means: numbers come from data feeds and code (not from a
language model's memory), uncertainty is stated, and the hit rate is visible.

## Principles
1. Code calculates, AI explains. Indicators and levels are computed deterministically.
2. Every view has a trigger, a target and an invalidation.
3. Never show invented or stale data as live. Show the source and time, or an error.
4. Practice before money. The model never places an order. It writes a strategy, and code runs it only after a
   code-based risk officer approves each order. Autonomy is earned in levels (Explain, Plan, Paper autopilot,
   Live with approval, Live within limits), and a strategy moves up only on its own graded record. Paper trading
   is the default and the only level open at launch. Real-money execution stays off (`LIVE_TRADING_ENABLED=false`)
   until the owner has broker approval and legal advice for each country served.
5. Keys stay on the server.

## Site map
| Page | What it does | Release |
|---|---|---|
| Desk (home) | Watchlist prices, macro strip, market news | v1 |
| Market | Live candles, EMA/RSI/MACD/ATR, support and resistance, "Analyse" | v1 |
| Chart Lab | Upload a chart screenshot, get a structured read checked against live data | v1 |
| Journal | Paper trades with reason, stop, fees and result | v1 |
| Risk | Position size and reward-to-risk calculator | v1 |
| Scorecard | Every AI call, graded: target hit, invalidated or open | v1 |
| Replay | Practise on past candles one bar at a time | v1 |
| Briefing | Spoken morning summary (text-to-speech) | v2 |
| Event radar | Map of fires, energy inventories and shipping linked to commodities | v2 |
| Alerts, accounts, sync | Price and level alerts; cross-device journal | v2 |
| Learn | Short lessons tied to your own journal mistakes | v3 |

## Ideas that make it different
- **Scorecard:** honesty as the headline feature.
- **Argue against me:** every analysis includes the strongest case for the other side.
- **Screenshot sanity check:** if the price in an image differs from the live price, say the chart is old.
- **Tilt guard (v2):** notice revenge trading in the journal and suggest a pause.
- **Replay:** builds skill without risking money.

## Analysis pipeline
```
image ──> vision model: what is visible (symbol, timeframe, patterns, levels)
              │
symbol ──> candle feed ──> code: trend, momentum, volatility, swing levels
              │
              └──> model writes bias, scenarios, risks, counter-case (JSON)
                       │
                  validation: schema, level sanity ──> UI ──> scorecard
```
A router prefers Gemini, Groq, OpenAI, then OpenRouter. It starts the next one after 4 seconds of silence or on
failure, waits out `Retry-After`, and `/api/health` checks every model id against the provider's live list.
Each market, timeframe and closed candle gets one shared read that nobody can re-roll.

## Data sources
| Need | v1 source | Key |
|---|---|---|
| Crypto candles | Coinbase Exchange public API | none |
| Stock and FX candles | Twelve Data, else a TradingView embed (chart only) | optional |
| Stock quotes and news | Finnhub | yes |
| Macro (rates, inflation, jobs) | FRED | yes |

**Licensing:** most data plans, free ones included, restrict showing data to the public. Read each provider's display
terms and get permission where needed **before** promoting the site.

## MCP connectors
MCP connectors give an AI assistant tools. They do not become a website's data feed: the site calls provider APIs with
its own keys and licence. Shortlist, by use:

- **Research while building:** CoinGecko, Crypto.com (crypto), Twelve Data, Alpha Vantage, FMP (prices and
  indicators), Financial Datasets (filings and statements), Aiera (events, transcripts), Bigdata.com and MT Newswires (news).
- **Building and running:** Vercel (hosting), Supabase (accounts and database, live since Phase 1), Figma (design, optional).

## Design
- **Look:** a quiet, serious desk. Deep ink-green, warm paper text, brass accent, teal for up and coral for down.
- **Type:** a serif for headlines, a clean sans for UI, monospace for every number.
- **Rules:** the chart is the hero; one primary action per screen; up and down never shown by colour alone;
  full keyboard use; readable on a phone; every panel has loading, empty and error states.

## Safety and legal
- Educational analysis, not personal financial advice. No "buy now" signals, no guaranteed returns.
- UK and other regulators restrict financial promotions and investment advice, especially for crypto. Get legal advice
  before promoting the site to the public.
- Rate limits, a daily AI cap, an optional access code and provider-side spend limits protect the keys.
- Data handling must match what runs in production. The Phase 1 schema is live: accounts, row-level security and a
  hash-chained ledger are stored in Supabase. The public privacy text must describe exactly what is stored, who can
  read it and how long it is kept. Until that text is written and reviewed, do not promote the site or add sign-up.
