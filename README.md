<p align="center"><img src="docs/readme/banner.svg" alt="TRADE4LIFE. AI trading that has to earn its autonomy in public." width="100%"></p>

<p align="center"><a href="https://trade4life.vercel.app"><b>Open the live site</b></a></p>

<img src="https://raw.githubusercontent.com/ThaddeusHackz/ThaddeusHackz/main/assets/ttechnologies-mark.svg" width="56" alt="TTECHNOLOGIES">

# Trade4Life · Paper trading journal

![Stage](https://img.shields.io/badge/Stage-Early_build-b58939?style=flat-square)

**Live charts, AI chart reads that get scored, and paper trading.** Educational only: no payments, no real-money execution, not financial advice.

## Run it

```bash
npm install
cp .env.example .env.local   # add your own keys; never commit this file
npm run dev
```

Crypto charts work with no keys. AI analysis needs `GEMINI_API_KEY` or `GROQ_API_KEY`. News and stock quotes need `FINNHUB_API_KEY`,
macro figures `FRED_API_KEY`, and stock/FX candles `TWELVEDATA_API_KEY`.

To deploy, import the repository into Vercel (or any Node 20+ host), add the variables there, and set `SITE_ACCESS_CODE`
or provider spend limits before sharing the address. Check each data provider's public-display terms first.

`npm test` runs the checks. The plan is in the [product blueprint](docs/BLUEPRINT.md).

## The original journal brief

The first design brief follows. Its worked example is now a test.

## First proposed workflow

1. Start a practice entry with a fictional symbol, entry price, quantity and reason.
2. Record a hypothetical exit price and simulated fees.
3. Compare the net result with the original note. Keep the original reasoning visible, even when the outcome is disappointing.

## Worked example

| Field | Fictional value |
|---|---:|
| Practice units | 5 |
| Entry / exit | 100 / 103 |
| Total fees | 2 |
| Net change | `(103 − 100) × 5 − 2 = 13` |

If the exit is 100, the result should be **−2**, not zero. That is the first proposed acceptance test.

## Design questions

- How should an unfinished entry differ from a closed one?
- Can a learner tell simulated balances from real money at a glance?
- Which notes would make a losing example useful to review?

[Open a design issue](https://github.com/TTECHNOLOGIEZ/TRADINGAPP---TRADE4LIFE/issues) with a fictional example, expected result and a sketch. Do not share brokerage records or account details.

[More from TTECHNOLOGIES](https://github.com/TTECHNOLOGIEZ)

