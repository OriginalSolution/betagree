# BetAgree — Multi-Source Football Model Consensus

Live football consensus analytics for [betagree.com](https://betagree.com). The dashboard blends accessible model, bookmaker, community, and editorial sources across 1X2, Over/Under 2.5, and BTTS, then compares the blended probability with SportyBet prices.

## Data pipeline

`scripts/refresh-consensus.mjs` loads every adapter in `scripts/adapters/` through the plugin registry. Adding another prediction site only requires dropping in a new adapter file that exports `meta` and `pull()`.

The registry currently includes the original feeds plus Wave 1–4 sources. New sites are added as drop-in adapters under `scripts/adapters/`, with shared HTML/JSON parsers in `scripts/lib/wave3.mjs`. SportyBet is pulled first with internal bounded concurrency, then the remaining sources run through a pool of 12 concurrent fetches with per-source timeouts so one slow site cannot stall the hourly refresh. Cloudflare-fronted sources use a Python `curl_cffi` helper and are skipped cleanly when blocked. Sister-site groups share one vote weight so correlated clones are not double-counted in consensus, Trap Alert, or chaos scoring. Fixtures are anchored on SportyBet, then unmatched ESPN games and high-consensus clustered fixtures are merged in so a SportyBet timeout cannot shrink the board to ESPN alone. Missing 1X2, Over/Under 2.5, BTTS, and Double Chance prices are filled from ESPN, Pinnacle, other adapters that expose odds, and the previous live snapshot.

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
