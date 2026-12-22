# BetAgree — Multi-Source Football Model Consensus

Live football consensus analytics for [betagree.com](https://betagree.com). The dashboard blends accessible model, bookmaker, community, and editorial sources across 1X2, Over/Under 2.5, and BTTS, then compares the blended probability with SportyBet prices.

## Data pipeline

`scripts/refresh-consensus.mjs` loads every adapter in `scripts/adapters/` through the plugin registry. Adding another prediction site only requires dropping in a new adapter file that exports `meta` and `pull()`.

Current adapters: SportyBet, ESPN / DraftKings, Statarea, ZuluBet, NVtips, FootballPredictions.ai, Vitibet, OLBG, SportyTrader, and FootyStats. FootyStats uses a Python `curl_cffi` helper and is skipped cleanly when that helper or the site is unavailable. Any blocked or timed-out source is skipped. Fixtures are anchored on SportyBet, with ESPN and clustered fallbacks if SportyBet is unreachable.

The GitHub Pages workflow refreshes `public/data/consensus.json` every 60 minutes and falls back to the last verified live feed at `https://betagree.com/data/consensus.json`.

## Run

```bash
npm install
pip install curl_cffi   # optional, enables FootyStats
npm run refresh
npm run dev
npm test
npm run typecheck
npm run build
```

Predictions are model-consensus analytics for informational purposes.
