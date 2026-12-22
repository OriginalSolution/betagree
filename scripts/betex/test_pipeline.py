#!/usr/bin/env python3
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from publish import select_slip_legs  # noqa: E402
from schema import emit_feed, valid_feed  # noqa: E402
from stage2_auto import build_auto_dossier, cup_totals_mismatch, run_stage2  # noqa: E402
import publish  # noqa: E402


STAGE1 = {
    "matches": {
        "cup-1": {
            "cup": True,
            "vig_1x2_pct": 5.2,
            "O2.5": 1.54,
            "GG": 1.5,
            "fair_O2.5": 0.61,
            "fair_GG": 0.58,
            "kickoff_gmt": "19:00",
            "match": "Barnet FC v Leicester",
            "league": "England | EFL Trophy",
            "home": "Barnet FC",
            "away": "Leicester",
        },
        "league-1": {
            "cup": False,
            "vig_1x2_pct": 4.8,
            "O2.5": 1.9,
            "GG": 1.8,
            "fair_O2.5": 0.48,
            "kickoff_gmt": "18:00",
            "match": "Alpha v Beta",
            "league": "Test | League",
            "home": "Alpha",
            "away": "Beta",
        },
    },
    "candidates": [
        {
            "event_id": "cup-1",
            "kickoff_gmt": "19:00",
            "match": "Barnet FC v Leicester",
            "league": "England | EFL Trophy",
            "cup": True,
            "selection": "U2.5",
            "selection_label": "U2.5",
            "odds": 2.05,
            "fair_implied_prob": 0.39,
            "model_prob": 0.62,
            "edge_pct": 23.0,
            "rules": ["VENUE_TOTALS_MISMATCH"],
            "confluence_count": 1,
            "tier": "CORE",
            "tags": ["NEEDS_CUP_PROFILE_CHECK"],
            "details": ["cup under"],
            "sporty": {"eventId": "cup-1", "marketId": "18", "specifier": "total=2.5", "outcomeId": "13"},
            "status": "PENDING_TEAM_NEWS",
            "match_markets": None,
        },
        {
            "event_id": "league-1",
            "kickoff_gmt": "18:00",
            "match": "Alpha v Beta",
            "league": "Test | League",
            "cup": False,
            "selection": "1X",
            "selection_label": "Alpha 1X",
            "odds": 1.4,
            "baseline_odds": 1.22,
            "fair_implied_prob": 0.7,
            "model_prob": 0.74,
            "edge_pct": 4.0,
            "rules": ["FTS_OPPONENT_DC"],
            "confluence_count": 1,
            "tier": "BANKER",
            "tags": [],
            "details": ["banker"],
            "sporty": {"eventId": "league-1", "marketId": "10", "specifier": None, "outcomeId": "9"},
            "status": "PENDING_TEAM_NEWS",
        },
        {
            "event_id": "league-2",
            "kickoff_gmt": "20:00",
            "match": "Gamma v Delta",
            "league": "Test | League",
            "cup": False,
            "selection": "GG",
            "selection_label": "GG",
            "odds": 1.95,
            "fair_implied_prob": 0.48,
            "model_prob": 0.7,
            "edge_pct": 22.0,
            "rules": ["VENUE_GG_MISMATCH"],
            "confluence_count": 1,
            "tier": "CORE",
            "tags": [],
            "details": ["gg"],
            "sporty": {"eventId": "league-2", "marketId": "29", "specifier": None, "outcomeId": "74"},
            "status": "PENDING_TEAM_NEWS",
        },
    ],
}


class Stage2Tests(unittest.TestCase):
    def test_cup_under_is_mismatch_when_market_prices_overs(self):
        self.assertTrue(cup_totals_mismatch(STAGE1["candidates"][0], STAGE1["matches"]["cup-1"]))

    def test_auto_stage2_approves_clean_leg_vetoes_steam_and_pivots_cup(self):
        previous = {
            "legs": [
                {"eventId": "league-1", "selection": "1X", "odds": 1.22},
            ]
        }
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "prev.json")
            with open(path, "w") as handle:
                json.dump(previous, handle)
            legs, pivots, dossier = run_stage2(STAGE1, previous_feed_path=path, news_lookup=None)

        by_sel = {(leg["event_id"], leg["selection"]): leg for leg in legs}
        self.assertEqual(by_sel[("league-2", "GG")]["status"], "APPROVED")
        self.assertEqual(by_sel[("league-1", "1X")]["status"], "VETOED")
        self.assertTrue(any("UNEXPLAINED_REVERSE_STEAM" in reason for reason in by_sel[("league-1", "1X")]["veto_reasons"]))
        self.assertEqual(by_sel[("cup-1", "U2.5")]["status"], "VETOED")
        pivot_legs = [leg for leg in legs if "RULE_CUP_ROTATION_GOALS" in (leg.get("rules") or [])]
        self.assertEqual(len(pivot_legs), 1)
        self.assertEqual(pivot_legs[0]["selection"], "O2.5")
        self.assertEqual(pivot_legs[0]["status"], "APPROVED")
        self.assertTrue(any(entry["event_id"] == "cup-1" for entry in dossier["matches"]))
        self.assertTrue(pivots)

    def test_cup_without_under_candidate_does_not_auto_pivot(self):
        stage1 = {
            "matches": {
                "cup-2": {
                    "cup": True,
                    "O2.5": 1.55,
                    "fair_O2.5": 0.62,
                    "match": "Cup Home v Cup Away",
                    "home": "Cup Home",
                    "away": "Cup Away",
                    "kickoff_gmt": "19:00",
                    "league": "England | FA Cup",
                }
            },
            "candidates": [],
        }
        legs, pivots, dossier = run_stage2(stage1, news_lookup=None)
        self.assertEqual(legs, [])
        self.assertEqual(pivots, [])
        self.assertEqual(dossier["matches"], [])

    def test_schema_emission_matches_betagree_contract(self):
        legs, pivots, _ = run_stage2(STAGE1, news_lookup=None)
        approved = [leg for leg in legs if leg["status"] == "APPROVED"]
        feed = emit_feed(legs, pivots, {"legs": approved, "n_legs": len(approved), "total_odds": 3.2}, date="2026-12-22", source="test")
        self.assertTrue(valid_feed(feed))
        self.assertEqual(feed["schema"], "betagree.pricing-edge.v1")
        self.assertTrue(all("eventId" in leg and "selectionLabel" in leg for leg in feed["legs"]))
        self.assertTrue(any(leg["status"] == "APPROVED" for leg in feed["legs"]))

    def test_slip_is_capped_to_one_best_leg_per_match(self):
        approved = [
            {"event_id": "a", "tier": "CORE", "confluence_count": 1, "edge_pct": 10, "kickoff_gmt": "18:00"},
            {"event_id": "a", "tier": "VALUE", "confluence_count": 1, "edge_pct": 20, "kickoff_gmt": "18:00"},
            {"event_id": "b", "tier": "BANKER", "confluence_count": 1, "edge_pct": 1, "kickoff_gmt": "19:00"},
        ]
        chosen = select_slip_legs(approved, limit=8)
        self.assertEqual([leg["event_id"] for leg in chosen], ["a", "b"])
        self.assertEqual(chosen[0]["tier"], "CORE")

    def test_publish_fallback_keeps_existing_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "pricing-edge.json")
            existing = emit_feed([], [], {"legs": [], "n_legs": 0, "total_odds": None}, date="2026-12-21", source="old")
            with open(path, "w") as handle:
                json.dump(existing, handle)

            def boom(*_args, **_kwargs):
                raise RuntimeError("upstream timeout")

            original = publish.live_matches
            publish.live_matches = boom
            try:
                code = publish.main(["--out", path, "--keep-existing", "--no-book", "--no-news"])
            finally:
                publish.live_matches = original
            self.assertEqual(code, 0)
            with open(path) as handle:
                kept = json.load(handle)
            self.assertEqual(kept["date"], "2026-12-21")


if __name__ == "__main__":
    unittest.main()
