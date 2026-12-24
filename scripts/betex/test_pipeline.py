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
from pricing_edge_v1 import (  # noqa: E402
    MODEL_VERSION,
    apply_previous_run_guards,
    apply_veto_gate,
    cup_rotation_pivot,
    rule_b_h2h_dc,
    stage1_scan,
    vig_engine,
    normalise,
)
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

    def test_model_version_is_v12(self):
        self.assertEqual(MODEL_VERSION, "pricing_edge_v1.2")
        feed = emit_feed([], [], {"legs": [], "n_legs": 0, "total_odds": None}, date="2026-12-24", source="test")
        self.assertEqual(feed["model"], "pricing_edge_v1.2")


def _odds(h, d, a, x2, o25=1.90, gg=1.80):
    return {
        "1x2": {"H": h, "D": d, "A": a},
        "dc": {"1X": round(1.0 / ((1 / h) + (1 / d)), 2), "12": 1.25, "X2": x2},
        "ou": {"O2.5": o25, "U2.5": 1.95},
        "btts": {"GG": gg, "NG": 1.90},
    }


def _rec(w, d, l, fts=30.0):
    n = w + d + l
    return {
        "n": n, "w": w, "d": d, "l": l, "record": f"{w}W-{d}D-{l}L",
        "gg_pct": 55.0, "o25_pct": 50.0, "fts_pct": fts, "cs_pct": 25.0,
    }


def _form(last5, unbeaten10, *, conceded=0, losing=0, matches_7d=1, days_since=7.0, fts=30.0, wins5=None):
    wins5 = last5.count("W") if wins5 is None else wins5
    return {
        "n": 10, "n5": len(last5), "last5": last5, "last10": last5 + "DDDDD",
        "unbeaten5": (len(last5) - last5.count("L")) / len(last5),
        "unbeaten10": unbeaten10, "wins5": wins5, "ppg10": 1.4, "fts": fts,
        "conceded_streak": conceded, "losing_streak": losing,
        "matches_last_7d": matches_7d, "days_since_last": days_since,
    }


def _match(event_id, home, away, odds, home_rec, away_rec, *, h2h=None, home_form=None, away_form=None,
           league="Test League", country="Test", home_table=None, away_table=None,
           home_utid=1, away_utid=1, home_lower_tier=False, away_lower_tier=False):
    return {
        "event_id": event_id, "kickoff_gmt": "18:00", "country": country, "league": league,
        "home": home, "away": away, "odds": odds,
        "stats": {
            "home_overall": home_rec, "away_overall": away_rec,
            "home_at_home": home_rec, "away_at_away": away_rec,
            "home_form": home_form, "away_form": away_form,
            "home_table": home_table or {}, "away_table": away_table or {},
            "home_utid": home_utid, "away_utid": away_utid,
            "home_lower_tier": home_lower_tier, "away_lower_tier": away_lower_tier,
            "h2h": h2h or {"n": 0},
        },
    }


class V12GateTests(unittest.TestCase):
    def test_h2h_dc_does_not_fire_when_current_form_disagrees(self):
        weak = _match(
            "h2h-weak", "Partizani", "Elbasani",
            _odds(1.55, 3.90, 6.20, 1.72),
            _rec(6, 2, 2), _rec(4, 2, 4),
            h2h={"n": 10, "home_w": 3, "draws": 2, "away_w": 5},
            home_form=_form("WWDLW", 0.80),
            away_form=_form("LDLWD", 0.60),
        )
        strong = _match(
            "h2h-strong", "Home FC", "Away FC",
            _odds(1.55, 3.90, 6.20, 1.72),
            _rec(4, 2, 4), _rec(6, 2, 2),
            h2h={"n": 10, "home_w": 3, "draws": 2, "away_w": 5},
            home_form=_form("LDLWD", 0.60),
            away_form=_form("WWDWD", 0.80),
        )
        weak_mv = normalise(weak)
        strong_mv = normalise(strong)
        self.assertEqual(rule_b_h2h_dc(weak_mv, vig_engine(weak_mv["odds"])), [])
        fired = rule_b_h2h_dc(strong_mv, vig_engine(strong_mv["odds"]))
        self.assertEqual(len(fired), 1)
        self.assertEqual(fired[0]["selection"], "X2")
        scan = stage1_scan([weak])
        self.assertFalse(any("H2H_DC_MISMATCH" in (c.get("rules") or []) for c in scan["candidates"]))

    def test_cup_rotation_does_not_pivot_gg_for_heavy_or_lower_tier_underdog(self):
        ctx = {
            "cup": True, "vig_1x2_pct": 5.5, "O2.5": 1.24, "GG": 1.56,
            "H": 1.12, "A": 15.0, "fair_GG": 0.58, "kickoff_gmt": "17:30",
            "match": "Galatasaray v Musspor", "league": "Turkiye | Turkiye Kupasi",
            "home": "Galatasaray", "away": "Musspor",
            "away_fts": 70.0, "away_form": _form("LLLLD", 0.20, fts=70.0),
            "away_table": {"pos": 16, "n": 18, "bottom": True},
            "home_utid": 52, "away_utid": 99, "away_lower_tier": True,
        }
        legs = [{
            "event_id": "cup-gg", "kickoff_gmt": "17:30", "match": "Galatasaray v Musspor",
            "selection": "U2.5", "selection_label": "U2.5", "odds": 2.05,
            "rules": ["VENUE_TOTALS_MISMATCH"], "confluence_count": 1, "tier": "CORE",
            "edge_pct": 10.0, "status": "APPROVED", "tags": [], "details": [],
        }]
        dossier = {"matches": [{
            "event_id": "cup-gg", "checked": True, "is_cup": True,
            "flags": [{"flag": "YOUTH_OR_HEAVY_ROTATION", "note": "rotated"}],
        }]}
        updated, pivots = cup_rotation_pivot(legs, dossier, {"cup-gg": ctx})
        self.assertEqual(updated[0]["status"], "VETOED")
        self.assertTrue(pivots)
        self.assertIsNone(pivots[0].get("pivot"))
        self.assertIn("no GG pivot", pivots[0]["note"])
        self.assertFalse(any(leg.get("selection") == "GG" and leg.get("status") == "APPROVED" for leg in updated))

        ctx_over = dict(ctx, **{"O2.5": 1.48, "fair_O2.5": 0.62})
        updated, pivots = cup_rotation_pivot(legs, dossier, {"cup-gg": ctx_over})
        self.assertEqual(pivots[0]["pivot"]["selection"], "O2.5")
        self.assertEqual(pivots[0]["pivot"]["status"], "APPROVED")

    def test_dc_recent_form_gate_vetoes_weak_form_double_chance(self):
        candidate = {
            "event_id": "lourosa", "kickoff_gmt": "18:00", "match": "Portimonense v Lourosa",
            "selection": "X2", "selection_label": "Lourosa X2", "odds": 1.51,
            "rules": ["FTS_OPPONENT_DC"], "tags": [], "details": [],
            "home_form": _form("WDLWD", 0.70),
            "away_form": _form("LLDLD", 0.40),
            "match_markets": {
                "home": "Portimonense", "away": "Lourosa",
                "H": 2.40, "A": 2.70, "home_form": _form("WDLWD", 0.70),
                "away_form": _form("LLDLD", 0.40),
            },
        }
        dossier = {"matches": [{"event_id": "lourosa", "checked": True, "flags": [], "boosters": []}]}
        out = apply_veto_gate([candidate], dossier)
        self.assertEqual(out[0]["status"], "VETOED")
        self.assertTrue(any("DC_RECENT_FORM_GATE" in reason for reason in out[0]["veto_reasons"]))

        candidate["away_form"] = _form("WWDWD", 0.80)
        candidate["match_markets"]["away_form"] = candidate["away_form"]
        out = apply_veto_gate([candidate], dossier)
        self.assertEqual(out[0]["status"], "APPROVED")

    def test_favourite_conceding_streak_vetoes_dc_and_injury_headlines_do_not_boost(self):
        candidate = {
            "event_id": "machida", "kickoff_gmt": "10:00", "match": "Machida v Kashiwa",
            "selection": "1X", "selection_label": "Machida 1X", "odds": 1.40,
            "rules": ["FTS_OPPONENT_DC"], "tags": [], "details": [],
            "home_form": _form("WDLWW", 0.80, conceded=6, losing=1, matches_7d=2, days_since=3.0),
            "away_form": _form("WDLWD", 0.70),
            "match_markets": {
                "home": "Machida", "away": "Kashiwa", "H": 1.70, "A": 4.40,
                "home_form": _form("WDLWW", 0.80, conceded=6, losing=1, matches_7d=2, days_since=3.0),
                "away_form": _form("WDLWD", 0.70),
            },
        }
        dossier = {"matches": [{
            "event_id": "machida", "checked": True, "flags": [],
            "boosters": [{"flag": "OPPONENT_INJURY_HEADLINE", "selections": ["1X"],
                          "note": "Kashiwa list 9 absentees"}],
        }]}
        out = apply_veto_gate([candidate], dossier)
        self.assertEqual(out[0]["status"], "VETOED")
        self.assertTrue(any("FAVOURITE_CONCEDING_STREAK" in reason for reason in out[0]["veto_reasons"]))
        self.assertEqual(out[0]["boosters"], [])
        self.assertTrue(any("injury headlines are ignored" in warning for warning in out[0].get("warnings") or []))

    def test_morning_run_does_not_readd_vetoed_trap_or_downgrade_safe_market(self):
        previous = {
            "legs": [
                {"eventId": "trap-1", "selection": "X2", "status": "VETOED", "odds": 1.90},
                {"eventId": "safe-1", "selection": "1X", "status": "APPROVED", "odds": 1.32},
            ]
        }
        legs = [
            {"event_id": "trap-1", "selection": "X2", "status": "APPROVED", "odds": 1.88, "rules": ["H2H_DC_MISMATCH"]},
            {"event_id": "safe-1", "selection": "GG", "status": "APPROVED", "odds": 1.85, "rules": ["VENUE_GG_MISMATCH"]},
            {"event_id": "safe-1", "selection": "1X", "status": "APPROVED", "odds": 1.32, "rules": ["FTS_OPPONENT_DC"]},
            {"event_id": "cup-ok", "selection": "O2.5", "status": "APPROVED", "odds": 1.54,
             "rules": ["RULE_CUP_ROTATION_GOALS"]},
        ]
        guarded = apply_previous_run_guards(legs, previous)
        by_sel = {(leg["event_id"], leg["selection"]): leg for leg in guarded}
        self.assertEqual(by_sel[("trap-1", "X2")]["status"], "VETOED")
        self.assertTrue(any("PREVIOUSLY_VETOED_TRAP" in reason for reason in by_sel[("trap-1", "X2")]["veto_reasons"]))
        self.assertEqual(by_sel[("safe-1", "GG")]["status"], "VETOED")
        self.assertTrue(any("MARKET_DOWNGRADE_CHASE" in reason for reason in by_sel[("safe-1", "GG")]["veto_reasons"]))
        self.assertEqual(by_sel[("safe-1", "1X")]["status"], "APPROVED")
        self.assertEqual(by_sel[("cup-ok", "O2.5")]["status"], "APPROVED")


if __name__ == "__main__":
    unittest.main()
