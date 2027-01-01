# BetAgree — Multi-Source Football Model Consensus

Live football consensus analytics for [betagree.com](https://betagree.com). The dashboard blends accessible model, bookmaker, community, and editorial sources across expanded SportyBet markets, then compares the blended probability with live SportyBet prices and publishes one-tap booking codes for every feed.

## Data pipeline

`scripts/refresh-consensus.mjs` loads every adapter in `scripts/adapters/` through the plugin registry. Adding another prediction site only requires dropping in a new adapter file that exports `meta` and `pull()`.

The registry currently includes the original feeds plus Wave 1–6 sources. New sites are added as drop-in adapters under `scripts/adapters/`, with shared HTML/JSON parsers in `scripts/lib/wave3.mjs`, `scripts/lib/wave5.mjs`, and `scripts/lib/wave6.mjs`. SportyBet is pulled first with internal bounded concurrency, then the remaining sources run through a pool of 16 concurrent fetches with per-source timeouts, 1–2 transient retries, and last-good upcoming-fixture fallback so one slow site cannot stall the hourly refresh. Cloudflare-fronted sources use a Python `curl_cffi` helper and are skipped cleanly when blocked. Sister-site groups share one vote weight so correlated clones are not double-counted in consensus, Trap Alert, or chaos scoring. Fixtures are anchored on SportyBet, then unmatched ESPN games and high-consensus clustered fixtures are merged in so a SportyBet timeout cannot shrink the board to ESPN alone. Missing 1X2, Over/Under 2.5, BTTS, and Double Chance prices are filled from ESPN, Pinnacle, other adapters that expose odds, and the previous live snapshot.

The GitHub Pages workflow refreshes `public/data/consensus.json` every 60 minutes, rebooks SportyBet GH slips, and publishes `https://betagree.com` without a manual step. Concurrency keeps an in-progress deploy from being cancelled mid-publish. If consensus refresh fails, the workflow restores the last verified live feed and rebooks from that snapshot. Secondary steps such as Track Record grading, lite-feed publish, and BetEX refresh fail soft and keep the last good files. Before booking, BetAgree drops matches that have already kicked off or start within 5 minutes, retries transient SportyBet errors with exponential backoff, and drops a rejected `bizCode: 19000` leg so one dead selection cannot kill a 50-leg slip. Booking and slip building default to the Africa/Accra calendar day (`?day=today`). Today's eligible consensus picks are also grouped into 100/90/80/70/60 agreement tiers (minimum 3 sites, one pick per match) and booked as separate SportyBet codes plus one combined slip. Market best-picks lists are grouped by Accra day, and each day can be booked as its own code. Tomorrow, Next 3 days, and All are explicit scopes; a thin Today slate is never padded with later fixtures. Primary `bookedFeeds` / lite-feed codes stay Today-only, with separate `*-tomorrow` codes when those slips can be booked. A keep-alive workflow pings `https://p2u-relay-c0mn.onrender.com/sportybet/share` so custom-slip booking stays warm. Published feeds include `automation` metadata (`mode`, `cadenceHours`, `lastAutoRunAt`, `nextEstimatedRunAt`, `slipsBooked`, `slipsAttempted`, `liveSources`, `totalSources`). Before that refresh, the vendored BetEX engine in `scripts/betex/` scans SportyBet GH + Sportradar, runs automated Stage 2 and the cup-rotation goals pivot, and writes `public/data/pricing-edge.json`. If that live scan fails, the workflow keeps the restored snapshot and the deploy continues.

Live squad intelligence is collected during the same refresh from 365Scores (predicted/confirmed XIs, missing players, recent results), SportsGambler injuries/suspensions, RotoWire lineups, and ESPN confirmed XIs near kickoff. Team rotation baselines and verified Form / FTS DNA are cached in `public/data/rotation-baselines.json`. Before a pick is scored against SportyBet odds, BetAgree computes last-5/last-10 form, PPG, and failed-to-score rates for both teams, then issues a Confirm / Flag / Downgrade squad verdict. Downgraded fragile picks are kept out of Ultra-Safe 80%+, Top Consensus Locks, and auto-booked slips.

High-odds market investigation runs on every non-SRL fixture whose pick is priced at 2.20+, where consensus beats the bookie implied probability by 12+ points, where a 65%+ consensus favourite is still 1.95+, or where odds drift against the pick. `scripts/lib/high-odds-investigator.mjs` combines squad news, cup/rotation context, Form/FTS DNA, and SportyBet vs BetKing prices, then writes a `marketInvestigation` verdict of Market Trap, High-Odds Caution, or Verified Value. Confirmed traps are excluded from Safe, Confidence, Top Locks, and auto-booked SportyBet GH slips.

Best picks, Shootout boards, Board filters, Codes, Full feed, BTTS market slips, Safe / Balanced / Value / Confidence / Top Locks / Acca slips, and BetEX / BetKing default picks use BTTS Yes (`GG`) only. BetAgree never surfaces or books BTTS No (`NG`).

BetAgree remains a multi-source consensus booking platform. Every displayed pick and SportyBet slip starts from the agreed market (agreeing sites / total sources and consensus %). Hard standing rules then govern those consensus picks: Form, xG, and FTS DNA plus league-relative goal baselines confirm, rank, or step a consensus pick down to the safest consensus-aligned market at or under **1.42**. A pick above 1.42 is allowed only as a documented `oddsException` with consensus, Form/xG/FTS, investigation, and league-benchmark reasons shown on the card. SRL, NG, Market Traps, and undocumented >1.42 legs stay off booked slips. Every card, slip row, and `feeds-lite.json` leg shows the real agreeing-site count (`agreeCount` / `totalSources`).

`scripts/grade-results.mjs` snapshots consensus and source picks, pulls live ESPN and 365Scores finals, and writes `public/data/track-record.json` with WON/LOST/VOID outcomes, 1u ROI, source accuracy, market splits, and High-Odds Intel verdict performance. Verified source hit rates feed Bayesian auto-weights after 15 graded picks. The Track Record view shows pending vs settled counts from those real scores.

`scripts/publish-lite-feeds.mjs` writes `public/data/feeds-lite.json` and `public/data/high-odds-intel.json` so partners can syndicate SportyBet GH codes and high-odds verdicts without downloading `consensus.json`. Both files stay mobile-sized, exclude SRL, and exclude BTTS No / NG.

The browser boot feed is a slim `public/data/consensus.json` (under 3 MB raw / 500 KB gzip). Extra markets, source breakdowns, and booked-slip legs load from `consensus-markets.json`, `consensus-detail.json`, and `booked-feeds.json`. `scripts/publish-frontend-feeds.mjs` rebuilds those files after every refresh/grade, prunes finished fixtures, caps Track Record history, and auto-compacts far-future fixtures if a huge weekend slate would otherwise breach the boot budget. `npm test` / `npm run build` still fail if a code change pushes payloads over those budgets.

Custom Shootout slips book through `https://p2u-relay-c0mn.onrender.com/sportybet/share` by default, posting `{ country: "gh", selections }` with at most 50 non-SRL legs. Set `VITE_SPORTYBET_PROXY_URL` to override that relay, including the Cloudflare Worker in `workers/sportybet-proxy/`. The client waits up to 25 seconds so a Render cold start can finish on the first tap. If live booking is blocked, the slip drawer surfaces the closest real pre-booked SportyBet GH code plus copy/WhatsApp/Telegram sharing. Booking codes are never invented.

SportyBet markets are fetched in comma-separated batches (`1,10,11,18,29,60`, `19,20,35,36,37,63`, `68,546,547`) so 1X2, Double Chance, Draw No Bet, O/U 1.5/2.5/3.5, BTTS, first-half, team totals, and combo prices land in one refresh. Models that only publish 1X2 / O/U 2.5 / BTTS still contribute derived consensus for the extra markets. BetExplorer Streaks adds winning, losing, unbeaten, winless, no-draw, and Over/Under 2.5 streaks, plus offense/defense form, as a high-signal source with match-card badges. After consensus, `scripts/lib/sportybet-book.mjs` books every major feed on SportyBet GH, including the Streaks feed, and stores the codes in `consensus.json` under `bookedFeeds`. Market feeds (`full` and every `market-*` tab) book up to 50 unique-match legs — SportyBet's per-slip maximum — in five groupings: Market, Odds Low → High, Odds High → Low, Confidence, and Kickoff. The dashboard booking bar switches among those live codes. SportyBet Double Chance (`marketId: 10`) is fetched with 1X2 / O2.5 / BTTS. Matches with 1X2 vig above 9.5% are flagged `highVig` and kept out of Top Consensus Locks and auto slips. Value edge is priced against vig-free fair probabilities. Top Locks require non-negative edge and prefer 3+ sources when the slate allows. Source weights use Bayesian shrinkage from `accuracy.json` only after a source has at least 15 graded picks. When a 1X2 consensus pick has moderate confidence or elevated draw risk, BetAgree exposes the safer SportyBet Double Chance cover and the Ultra-Safe slip profile can book it. `public/data/pricing-edge.json` is joined onto consensus fixtures by SportyBet `eventId === match.id`, with a team-name + kickoff fallback. Counter-Edge, Vetoed / Trap, BetEX Confirms, Cup Rotation → Goals, and BetKings (BetEX agrees with BetAgree, not high-vig, not vetoed) are derived from that join. The Shootout nav also has dedicated **BetEX** and **BetKing** views. BetKing is a live bookmaker adapter (`scripts/adapters/betking.mjs`) that reads BetKing display feeds and popular football boards, drops every SRL / Simulated Reality League match, and books SportyBet GH codes for both BetEX and BetKing on the Codes tab.

## `public/data/pricing-edge.json` schema

The hourly GitHub Actions build regenerates this file automatically via `scripts/betex/publish.py`. Keep this shape:

```json
{
  "schema": "betagree.pricing-edge.v1",
  "model": "pricing_edge_v1.1",
  "date": "YYYY-MM-DD",
  "publishedAt": "ISO-8601",
  "stage": "STAGE_1 | STAGE_2",
  "status": "PENDING_TEAM_NEWS | APPROVED",
  "source": "dossier name",
  "shareCode": "optional SportyBet GH code",
  "link": "https://www.sportybet.com/gh/?shareCode=...",
  "pendingTeamNews": false,
  "slip": { "nLegs": 8, "totalOdds": 104.72, "legs": [] },
  "legs": [
    {
      "eventId": "sr:match:...",
      "kickoffGmt": "18:00",
      "home": "Home",
      "away": "Away",
      "match": "Home v Away",
      "league": "Country | League",
      "cup": false,
      "selection": "GG",
      "selectionLabel": "GG",
      "odds": 2.1,
      "fairImpliedProb": 0.4459,
      "vig1x2Pct": 4.79,
      "rules": ["VENUE_GG_MISMATCH"],
      "tags": [],
      "details": ["..."],
      "tier": "CORE",
      "status": "APPROVED | PENDING_TEAM_NEWS | VETOED",
      "vetoReasons": [],
      "boosters": [],
      "teamNewsNotes": null,
      "sporty": { "eventId": "sr:match:...", "marketId": "29", "specifier": null, "outcomeId": "74" }
    }
  ],
  "pivots": [
    {
      "eventId": "sr:match:...",
      "match": "Home v Away",
      "home": "Home",
      "away": "Away",
      "kickoffGmt": "19:00",
      "triggerFlags": ["YOUTH_OR_HEAVY_ROTATION"],
      "selection": "O2.5",
      "selectionLabel": "O2.5",
      "odds": 1.54,
      "status": "APPROVED"
    }
  ]
}
```

## Run

```bash
npm install
pip install curl_cffi   # optional, enables FootyStats
npm run refresh:pricing-edge
npm run refresh
npm run lite
npm run grade
npm run dev
npm test
npm run typecheck
npm run build
```

Predictions are model-consensus analytics for informational purposes.
