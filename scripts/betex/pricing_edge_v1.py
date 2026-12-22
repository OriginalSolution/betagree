#!/usr/bin/env python3
"""
BetEX Pricing Edge v1.1  --  SportyBet GH odds-pricing investigation + pre-kickoff team-news veto.

Formalises the 22 Dec 2026 two-stage workflow:
  Stage 1  Vig engine + 5 generalisable pricing-edge detectors (A-E).
  Stage 2  Mandatory pre-kickoff team-news / motivation veto gate (apply_veto_gate).
  Stage 3  CLI modes: live scan, veto application, SportyBet GH shareCode booking, audit log,
           and a Dec 22 backtest against the saved snapshots.

Principle (Joe, 22 Dec): marry the data, team news and bookmaker pricing to back what the match is
actually screaming will happen -- never chase a contrarian / underdog price just because it is big.
v1.1 adds the Stage 2 CUP ROTATION GOALS PIVOT (RULE_CUP_ROTATION_GOALS): in cup ties with confirmed
heavy rotation, veto Under 2.5 and fragile side picks and pivot to Over 2.5 / GG.

Joe's standing FTS rule: a high failed-to-score rate is translated into the team NOT winning
(opponent Double Chance 1X / X2), never into NG.

CLI
  python3 pricing_edge_v1.py --scan-live [--after HH:MM]
  python3 pricing_edge_v1.py --apply-veto <stage1.json> <veto.json>
  python3 pricing_edge_v1.py --book <approved.json> [--dry-run] [--allow-unvetted]
  python3 pricing_edge_v1.py --backtest-dec22
  python3 pricing_edge_v1.py --make-veto-template <stage1.json>
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
RUNS = os.path.join(HERE, "model_runs")
GHANA = timezone(timedelta(0))  # Africa/Accra == UTC
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"
MODEL_VERSION = "pricing_edge_v1.1"
if HERE not in sys.path:
    sys.path.insert(0, HERE)

# ----------------------------------------------------------------------------------------------
# Thresholds (all generalisable; no team names are used anywhere in the rules)
# ----------------------------------------------------------------------------------------------
T = {
    # Vig engine
    "max_1x2_vig_pct": 9.5,          # skip match if 1X2 overround > 9.5%
    "sharp_1x2_vig_pct": 4.5,        # Rule D requires a sharp flagship market
    # Rule A - venue GG mismatch
    "A_venue_gg_min": 70.0,
    "A_gg_odds_min": 1.80,
    "A_gg_fair_prob_max": 0.53,
    # Rule B - H2H double-chance mismatch
    "B_h2h_unbeaten_min": 0.70,
    "B_h2h_min_n": 5,
    "B_dc_odds_min": 1.60,
    "B_dc_fair_prob_max": 0.59,
    "B_short_fav_max": 1.65,         # favourite priced short off season totals
    "B_collapse_loss_rate": 0.70,    # "total collapse" = lost >= 70% of last-10 overall
    # Rule C - failed-to-score -> opponent double chance
    "C_venue_fts_min": 50.0,
    "C_overall_fts_min": 60.0,
    "C_opp_venue_unbeaten_min": 0.60,
    "C_core_value_odds_min": 1.50,
    "C_banker_odds_min": 1.15,
    "C_max_odds": 2.60,              # above this the DC is a longshot, not a "not winning" edge
    # Rule D - sharp-form double chance
    "D_unbeaten_last10_min": 0.80,
    "D_venue_unbeaten_min": 0.70,
    "D_dc_odds_min": 1.80,
    # Rule E - venue totals mismatch
    "E_divergence_pp": 18.0,
    "E_low_venue_o25_max": 40.0,
    "E_high_venue_o25_min": 70.0,
    "E_u25_odds_min": 1.95,
    "E_o25_odds_min": 1.90,
    # Tiering
    "tier_core_min_edge": 0.10,
    "banker_odds_max": 1.35,
    # Veto gate
    "reverse_steam_drift": 0.15,
    # v1.1 cup-rotation goals pivot
    "P_o25_min_odds": 1.35,
    "P_gg_min_odds": 1.45,
    "P_max_1x2_vig_pct": 9.5,
}

CUP_ROTATION_FLAGS = {"YOUTH_OR_HEAVY_ROTATION", "CUP_TOTALS_MISMATCH"}
FRAGILE_SIDE_SELECTIONS = {"1", "X", "2", "1X", "X2", "12"}

CUP_KEYWORDS = ("cup", "trophy", "copa", "coppa", "coupe", "pokal", "kupasi", "kupa", "taca", "taça",
                "supercoppa", "super cup", "supercup")

HARD_VETO_FLAGS = {
    "YOUTH_OR_HEAVY_ROTATION": "Backed side (or its key unit) is fielding youth / heavily rotated.",
    "LOW_MOTIVATION_CUP": "Manager/club treats the tie as a distraction or 'disastrous fixture'.",
    "CUP_TOTALS_MISMATCH": "Cup scoring profile contradicts a totals pick built on league splits.",
    "KEY_INJURY_CRISIS": "2+ starting centre-backs (or key unit) out on a side we need to be solid.",
    "UNEXPLAINED_REVERSE_STEAM": "Selection drifted >= 0.15 against us with no supporting news.",
    "LINEUP_REVERSE_STEAM": "Selection drifted sharply at lineup release (likely rotation).",
}
BOOSTER_FLAGS = {
    "NEUTRAL_VENUE_FAV_PENALTY": 1,   # favourite loses home advantage
    "OPPONENT_ROTATION": 1,          # opponent weakened
    "SHARP_STEAM_CONFIRMATION": 1,   # sharp money moved toward our selection
}

# SportyBet market / outcome ids (verified against booked codes on 22 Dec 2026)
SPORTY_IDS = {
    "1":   {"marketId": "1",  "specifier": None,         "outcomeId": "1"},
    "X":   {"marketId": "1",  "specifier": None,         "outcomeId": "2"},
    "2":   {"marketId": "1",  "specifier": None,         "outcomeId": "3"},
    "1X":  {"marketId": "10", "specifier": None,         "outcomeId": "9"},
    "12":  {"marketId": "10", "specifier": None,         "outcomeId": "10"},
    "X2":  {"marketId": "10", "specifier": None,         "outcomeId": "11"},
    "O2.5": {"marketId": "18", "specifier": "total=2.5", "outcomeId": "12"},
    "U2.5": {"marketId": "18", "specifier": "total=2.5", "outcomeId": "13"},
    "GG":  {"marketId": "29", "specifier": None,         "outcomeId": "74"},
    "NG":  {"marketId": "29", "specifier": None,         "outcomeId": "76"},
}


# ----------------------------------------------------------------------------------------------
# 1. Vig & vig-free implied probability engine
# ----------------------------------------------------------------------------------------------
def _ok(o):
    try:
        return o is not None and float(o) > 1.0
    except (TypeError, ValueError):
        return False


def overround(prices):
    """Return (vig_pct, fair_probs dict). vig_pct = (sum(1/odds) - 1) * 100."""
    inv = {k: 1.0 / float(v) for k, v in prices.items() if _ok(v)}
    if len(inv) != len(prices) or not inv:
        return None, {}
    s = sum(inv.values())
    return round((s - 1.0) * 100.0, 2), {k: v / s for k, v in inv.items()}


def vig_engine(odds: dict) -> dict:
    """Compute vig and vig-free probabilities for 1X2, DC, O/U 2.5 and GG/NG.

    Note on DC: the three Double Chance outcomes overlap (each result is covered by two of them),
    so a fairly priced DC book sums to 2.0, not 1.0.  DC vig = (sum(1/odds) - 2) * 100, and the
    vig-free DC probability is taken from the vig-free 1X2 book (1X = H + D, X2 = D + A), which is
    the consistent, vig-free reference.
    """
    x = odds.get("1x2") or {}
    dc = odds.get("dc") or {}
    ou = odds.get("ou") or {}
    bt = odds.get("btts") or {}
    out = {"markets": {}, "skip": False, "skip_reasons": []}

    v1, f1 = overround({k: x.get(k) for k in ("H", "D", "A")})
    out["markets"]["1x2"] = {"vig_pct": v1, "fair": f1}

    dc_present = {k: dc.get(k) for k in ("1X", "12", "X2") if _ok(dc.get(k))}
    dc_vig = None
    if len(dc_present) == 3:
        dc_vig = round((sum(1.0 / float(v) for v in dc_present.values()) - 2.0) * 100.0, 2)
    fdc = {}
    if f1:
        fdc = {"1X": f1["H"] + f1["D"], "X2": f1["D"] + f1["A"], "12": f1["H"] + f1["A"]}
    out["markets"]["dc"] = {"vig_pct": dc_vig, "fair": fdc, "prices": dc_present}

    ou25 = {"O2.5": ou.get("O2.5"), "U2.5": ou.get("U2.5")}
    if all(_ok(v) for v in ou25.values()):
        v2, f2 = overround(ou25)
    else:
        v2, f2 = None, {}
        out["skip_reasons"].append("missing O/U 2.5 market")
    out["markets"]["ou25"] = {"vig_pct": v2, "fair": f2}

    gg = {"GG": bt.get("GG"), "NG": bt.get("NG")}
    if all(_ok(v) for v in gg.values()):
        v3, f3 = overround(gg)
    else:
        v3, f3 = None, {}
        out["skip_reasons"].append("missing GG/NG market")
    out["markets"]["btts"] = {"vig_pct": v3, "fair": f3}

    if v1 is None:
        out["skip_reasons"].append("missing 1X2 market")
    elif v1 > T["max_1x2_vig_pct"]:
        out["skip_reasons"].append(f"high-vig trap market (1X2 vig {v1}% > {T['max_1x2_vig_pct']}%)")
    out["skip"] = bool(out["skip_reasons"])
    out["sharp"] = v1 is not None and v1 <= T["sharp_1x2_vig_pct"]
    return out


# ----------------------------------------------------------------------------------------------
# Normalised match view
# ----------------------------------------------------------------------------------------------
def _rec(s):
    """Summarise a stats block: returns dict with n, unbeaten rate, loss rate, pct fields."""
    if not s or not s.get("n"):
        return None
    n = s["n"]
    return {
        "n": n, "w": s.get("w", 0), "d": s.get("d", 0), "l": s.get("l", 0),
        "record": s.get("record"),
        "unbeaten": (s.get("w", 0) + s.get("d", 0)) / n,
        "loss_rate": s.get("l", 0) / n,
        "gg": s.get("gg_pct"), "o25": s.get("o25_pct"), "fts": s.get("fts_pct"), "cs": s.get("cs_pct"),
    }


def is_cup(league: str, country: str = "") -> bool:
    s = f"{league} {country}".lower()
    return any(k in s for k in CUP_KEYWORDS)


def normalise(m: dict) -> dict:
    st = m.get("stats") or {}
    h2h = st.get("h2h") or {}
    o = m.get("odds") or {}
    return {
        "event_id": m.get("event_id"),
        "kickoff_gmt": m.get("kickoff_gmt"),
        "country": m.get("country", ""),
        "league": m.get("league", ""),
        "home": m.get("home"), "away": m.get("away"),
        "match": f"{m.get('home')} v {m.get('away')}",
        "odds": o,
        "baseline_odds": m.get("baseline_odds") or {},
        "home_overall": _rec(st.get("home_overall")),
        "away_overall": _rec(st.get("away_overall")),
        "home_venue": _rec(st.get("home_at_home")),
        "away_venue": _rec(st.get("away_at_away")),
        "h2h": h2h if h2h.get("n") else {"n": 0},
        "cup": is_cup(m.get("league", ""), m.get("country", "")),
        "has_stats": bool(_rec(st.get("home_overall")) and _rec(st.get("away_overall"))),
    }


def price_of(mv, sel):
    o = mv["odds"]
    if sel in ("1X", "X2", "12"):
        return (o.get("dc") or {}).get(sel)
    if sel in ("O2.5", "U2.5"):
        return (o.get("ou") or {}).get(sel)
    if sel in ("GG", "NG"):
        return (o.get("btts") or {}).get(sel)
    if sel in ("1", "X", "2"):
        return (o.get("1x2") or {}).get({"1": "H", "X": "D", "2": "A"}[sel])
    return None


def fair_of(vig, sel):
    mk = vig["markets"]
    if sel in ("1X", "X2", "12"):
        return mk["dc"]["fair"].get(sel)
    if sel in ("O2.5", "U2.5"):
        return mk["ou25"]["fair"].get(sel)
    if sel in ("GG", "NG"):
        return mk["btts"]["fair"].get(sel)
    if sel in ("1", "X", "2"):
        return mk["1x2"]["fair"].get({"1": "H", "X": "D", "2": "A"}[sel])
    return None


def baseline_price_of(mv, sel):
    b = mv.get("baseline_odds") or {}
    if not b:
        return None
    return price_of({"odds": b}, sel)


# ----------------------------------------------------------------------------------------------
# 2. Stage 1 detectors
# ----------------------------------------------------------------------------------------------
def rule_a_venue_gg(mv, vig):
    """VENUE_GG_MISMATCH -> GG."""
    hv, av = mv["home_venue"], mv["away_venue"]
    if not hv or not av or hv["gg"] is None or av["gg"] is None:
        return []
    gg_odds = price_of(mv, "GG")
    fair = fair_of(vig, "GG")
    if not _ok(gg_odds) or fair is None:
        return []
    comb = (hv["gg"] + av["gg"]) / 2.0
    if (hv["gg"] >= T["A_venue_gg_min"] and av["gg"] >= T["A_venue_gg_min"] and comb >= T["A_venue_gg_min"]
            and gg_odds >= T["A_gg_odds_min"] and fair <= T["A_gg_fair_prob_max"]):
        return [{
            "rule": "VENUE_GG_MISMATCH", "selection": "GG",
            "model_prob": comb / 100.0,
            "detail": (f"home venue GG {hv['gg']}%, away venue GG {av['gg']}% (avg {comb:.0f}%) vs "
                       f"GG @ {gg_odds} (vig-free {fair*100:.1f}%)"),
        }]
    return []


def _h2h_unbeaten(mv, side):
    """Share of H2Hs in which 'side' ('home'/'away') did not lose, from the CURRENT fixture perspective."""
    h = mv["h2h"]
    n = h.get("n") or 0
    if n < T["B_h2h_min_n"]:
        return None, n
    if side == "home":
        unb = (h.get("home_w", 0) + h.get("draws", 0)) / n
    else:
        unb = (h.get("away_w", 0) + h.get("draws", 0)) / n
    return unb, n


def rule_b_h2h_dc(mv, vig):
    """H2H_DC_MISMATCH -> underdog Double Chance."""
    x = mv["odds"].get("1x2") or {}
    if not (_ok(x.get("H")) and _ok(x.get("A"))):
        return []
    if x["H"] == x["A"]:
        return []
    dog = "home" if x["H"] > x["A"] else "away"
    fav_odds = min(x["H"], x["A"])
    sel = "1X" if dog == "home" else "X2"
    unb, n = _h2h_unbeaten(mv, dog)
    if unb is None or unb < T["B_h2h_unbeaten_min"]:
        return []
    dc_odds = price_of(mv, sel)
    fair = fair_of(vig, sel)
    if not _ok(dc_odds) or fair is None:
        return []
    if dc_odds < T["B_dc_odds_min"] or fair > T["B_dc_fair_prob_max"]:
        return []
    dog_overall = mv["home_overall"] if dog == "home" else mv["away_overall"]
    collapse = bool(dog_overall and dog_overall["loss_rate"] >= T["B_collapse_loss_rate"])
    short_fav = fav_odds <= T["B_short_fav_max"]
    if collapse and not short_fav:
        return []
    dog_name = mv["home"] if dog == "home" else mv["away"]
    h = mv["h2h"]
    rec = (f"{h.get('away_w',0)}W-{h.get('draws',0)}D-{h.get('home_w',0)}L" if dog == "away"
           else f"{h.get('home_w',0)}W-{h.get('draws',0)}D-{h.get('away_w',0)}L")
    why = []
    if not collapse:
        why.append(f"underdog not in collapse ({dog_overall['record'] if dog_overall else 'n/a'} last 10)")
    if short_fav:
        why.append(f"favourite priced short @ {fav_odds}")
    return [{
        "rule": "H2H_DC_MISMATCH", "selection": sel,
        "model_prob": unb,
        "detail": (f"underdog {dog_name} unbeaten in {unb*100:.0f}% of last {n} H2H ({rec}); "
                   f"{sel} @ {dc_odds} (vig-free {fair*100:.1f}%); " + "; ".join(why)),
    }]


def rule_c_fts_opp_dc(mv, vig):
    """FTS_OPPONENT_DC (Joe's rule): team fails to score often -> opponent Double Chance, never NG."""
    out = []
    # (failing side, failing venue stats, failing overall stats, opponent venue stats, opponent DC)
    combos = [
        ("away", mv["away_venue"], mv["away_overall"], mv["home_venue"], "1X"),
        ("home", mv["home_venue"], mv["home_overall"], mv["away_venue"], "X2"),
    ]
    for side, vs, ov, opp_vs, sel in combos:
        if not vs or not opp_vs:
            continue
        fts_v = vs.get("fts")
        fts_o = ov.get("fts") if ov else None
        trig = []
        if fts_v is not None and fts_v >= T["C_venue_fts_min"]:
            trig.append(f"venue FTS {fts_v}%")
        if fts_o is not None and fts_o >= T["C_overall_fts_min"]:
            trig.append(f"overall FTS {fts_o}%")
        if not trig:
            continue
        if opp_vs["unbeaten"] < T["C_opp_venue_unbeaten_min"]:
            continue
        dc_odds = price_of(mv, sel)
        if not _ok(dc_odds) or dc_odds < T["C_banker_odds_min"] or dc_odds > T["C_max_odds"]:
            continue
        klass = "CORE_VALUE" if dc_odds >= T["C_core_value_odds_min"] else "BANKER_DC"
        fail_name = mv["away"] if side == "away" else mv["home"]
        # model prob: opponent venue unbeaten blended with complement of failing side's scoring rate
        model = (opp_vs["unbeaten"] + (1 - (fts_v or 0) / 100.0)) / 2.0
        out.append({
            "rule": "FTS_OPPONENT_DC", "selection": sel, "model_prob": model, "class": klass,
            "detail": (f"{fail_name} {' / '.join(trig)} ({vs['record']} at venue); opponent "
                       f"{opp_vs['unbeaten']*100:.0f}% unbeaten at venue ({opp_vs['record']}); "
                       f"{sel} @ {dc_odds} -> {klass}"),
        })
    return out


def rule_d_sharp_form_dc(mv, vig):
    """SHARP_FORM_DC: sharp market, strong unbeaten side whose DC is >= 1.80."""
    if not vig.get("sharp"):
        return []
    out = []
    for side, ov, vs, sel in (("home", mv["home_overall"], mv["home_venue"], "1X"),
                              ("away", mv["away_overall"], mv["away_venue"], "X2")):
        if not ov or not vs:
            continue
        if ov["unbeaten"] < T["D_unbeaten_last10_min"] or vs["unbeaten"] < T["D_venue_unbeaten_min"]:
            continue
        dc_odds = price_of(mv, sel)
        if not _ok(dc_odds) or dc_odds < T["D_dc_odds_min"]:
            continue
        name = mv["home"] if side == "home" else mv["away"]
        out.append({
            "rule": "SHARP_FORM_DC", "selection": sel,
            "model_prob": (ov["unbeaten"] + vs["unbeaten"]) / 2.0,
            "detail": (f"sharp 1X2 vig {vig['markets']['1x2']['vig_pct']}%; {name} {ov['record']} last 10 "
                       f"({ov['unbeaten']*100:.0f}% unbeaten), {vs['record']} at venue; {sel} @ {dc_odds}"),
        })
    return out


def rule_e_venue_totals(mv, vig):
    """VENUE_TOTALS_MISMATCH -> U2.5 or O2.5 (cup ties tagged NEEDS_CUP_PROFILE_CHECK)."""
    hv, av = mv["home_venue"], mv["away_venue"]
    if not hv or not av or hv["o25"] is None or av["o25"] is None:
        return []
    fo = fair_of(vig, "O2.5")
    if fo is None:
        return []
    avg_o = (hv["o25"] + av["o25"]) / 2.0
    out = []
    u_odds, o_odds = price_of(mv, "U2.5"), price_of(mv, "O2.5")
    tags = ["NEEDS_CUP_PROFILE_CHECK"] if mv["cup"] else []
    # Under: both venue O2.5 <= 40%, U2.5 price long enough, venue under-rate exceeds fair by >= 18pp
    if (hv["o25"] <= T["E_low_venue_o25_max"] and av["o25"] <= T["E_low_venue_o25_max"]
            and _ok(u_odds) and u_odds >= T["E_u25_odds_min"]
            and ((100 - avg_o) - (1 - fo) * 100) >= T["E_divergence_pp"]):
        out.append({"rule": "VENUE_TOTALS_MISMATCH", "selection": "U2.5", "model_prob": (100 - avg_o) / 100,
                    "tags": tags,
                    "detail": (f"venue O2.5 {hv['o25']}% / {av['o25']}% (under avg {100-avg_o:.0f}%) vs "
                               f"U2.5 @ {u_odds} (vig-free {(1-fo)*100:.1f}%)")})
    # Over: both venue O2.5 >= 70%, O2.5 price long enough, divergence >= 18pp
    if (hv["o25"] >= T["E_high_venue_o25_min"] and av["o25"] >= T["E_high_venue_o25_min"]
            and _ok(o_odds) and o_odds >= T["E_o25_odds_min"]
            and (avg_o - fo * 100) >= T["E_divergence_pp"]):
        out.append({"rule": "VENUE_TOTALS_MISMATCH", "selection": "O2.5", "model_prob": avg_o / 100,
                    "tags": tags,
                    "detail": (f"venue O2.5 {hv['o25']}% / {av['o25']}% vs O2.5 @ {o_odds} "
                               f"(vig-free {fo*100:.1f}%)")})
    return out


RULES = [rule_a_venue_gg, rule_b_h2h_dc, rule_c_fts_opp_dc, rule_d_sharp_form_dc, rule_e_venue_totals]

CONFLICTS = {  # selections that cannot both be right / are contradictory on one slip
    frozenset(("O2.5", "U2.5")), frozenset(("GG", "NG")), frozenset(("1X", "X2")),
    frozenset(("1X", "2")), frozenset(("X2", "1")),
}


def tier_of(odds, edge, confluence, klass=None):
    if odds < T["banker_odds_max"] or klass == "BANKER_DC":
        return "BANKER"
    if confluence >= 2 or edge >= T["tier_core_min_edge"]:
        return "CORE"
    return "VALUE"


def selection_label(mv, sel):
    return {"1X": f"{mv['home']} 1X", "X2": f"{mv['away']} X2", "1": f"{mv['home']} Win",
            "2": f"{mv['away']} Win", "X": "Draw"}.get(sel, sel)


def _market_ctx(mv, vig):
    o = mv["odds"]
    return {"cup": mv["cup"], "vig_1x2_pct": vig["markets"]["1x2"]["vig_pct"],
            "O2.5": (o.get("ou") or {}).get("O2.5"), "U2.5": (o.get("ou") or {}).get("U2.5"),
            "GG": (o.get("btts") or {}).get("GG"),
            "fair_O2.5": vig["markets"]["ou25"]["fair"].get("O2.5"),
            "fair_GG": vig["markets"]["btts"]["fair"].get("GG"),
            "kickoff_gmt": mv["kickoff_gmt"], "match": mv["match"],
            "league": f"{mv['country']} | {mv['league']}", "home": mv["home"], "away": mv["away"]}


def market_index(matches: list) -> dict:
    """event_id -> market context for every fixture (used by the cup-rotation pivot)."""
    idx = {}
    for m in matches:
        mv = normalise(m)
        idx[mv["event_id"]] = _market_ctx(mv, vig_engine(mv["odds"]))
    return idx


def stage1_scan(matches: list) -> dict:
    candidates, skipped, evaluated = [], [], []
    for m in matches:
        mv = normalise(m)
        vig = vig_engine(mv["odds"])
        row = {"event_id": mv["event_id"], "kickoff_gmt": mv["kickoff_gmt"], "match": mv["match"],
               "league": f"{mv['country']} | {mv['league']}", "cup": mv["cup"],
               "vig": {k: v["vig_pct"] for k, v in vig["markets"].items()},
               "fair": {k: {kk: round(vv, 4) for kk, vv in v["fair"].items()} for k, v in vig["markets"].items()}}
        if vig["skip"]:
            row["skip_reasons"] = vig["skip_reasons"]
            skipped.append(row); continue
        if not mv["has_stats"]:
            row["skip_reasons"] = ["no team stats feed"]
            skipped.append(row); continue
        sigs = []
        for fn in RULES:
            sigs.extend(fn(mv, vig))
        row["signals"] = len(sigs)
        evaluated.append(row)
        # merge by selection
        by_sel = {}
        for s in sigs:
            by_sel.setdefault(s["selection"], []).append(s)
        for sel, group in by_sel.items():
            odds = float(price_of(mv, sel))
            fair = fair_of(vig, sel)
            model = sum(g["model_prob"] for g in group) / len(group)
            edge = model - fair
            rules = sorted({g["rule"] for g in group})
            klass = next((g.get("class") for g in group if g.get("class")), None)
            tags = sorted({t for g in group for t in g.get("tags", [])})
            base = baseline_price_of(mv, sel)
            drift = round(odds - base, 2) if _ok(base) else None
            sid = SPORTY_IDS[sel]
            candidates.append({
                "event_id": mv["event_id"], "kickoff_gmt": mv["kickoff_gmt"], "match": mv["match"],
                "league": f"{mv['country']} | {mv['league']}", "cup": mv["cup"],
                "selection": sel, "selection_label": selection_label(mv, sel), "odds": odds,
                "baseline_odds": base, "drift_since_baseline": drift,
                "fair_implied_prob": round(fair, 4), "model_prob": round(model, 4),
                "edge_pct": round(edge * 100, 2),
                "rules": rules, "confluence_count": len(rules),
                "tier": tier_of(odds, edge, len(rules), klass), "class": klass,
                "tags": tags, "details": [g["detail"] for g in group],
                "vig_1x2_pct": vig["markets"]["1x2"]["vig_pct"],
                "sporty": {"eventId": mv["event_id"], **sid},
                "status": "PENDING_TEAM_NEWS",
                "match_markets": _market_ctx(mv, vig),
            })
    # conflict detection within a match (kept, but flagged)
    for c in candidates:
        c["conflicts"] = sorted({o["selection_label"] for o in candidates
                                 if o["event_id"] == c["event_id"] and o is not c
                                 and frozenset((o["selection"], c["selection"])) in CONFLICTS})
    order = {"CORE": 0, "VALUE": 1, "BANKER": 2}
    candidates.sort(key=lambda c: (c["kickoff_gmt"] or "", order[c["tier"]], -c["edge_pct"]))
    return {"candidates": candidates, "skipped": skipped, "evaluated": evaluated,
            "matches": market_index(matches)}


# ----------------------------------------------------------------------------------------------
# 3. Stage 2 veto gate
# ----------------------------------------------------------------------------------------------
def _dossier_lookup(dossier: dict, c: dict):
    entries = dossier.get("matches", dossier) if isinstance(dossier, dict) else dossier
    if isinstance(entries, dict):
        if c["event_id"] in entries:
            return entries[c["event_id"]]
        entries = list(entries.values())
    for e in entries or []:
        if not isinstance(e, dict):
            continue
        if e.get("event_id") and e["event_id"] == c["event_id"]:
            return e
    for e in entries or []:
        if isinstance(e, dict) and e.get("match"):
            a = e["match"].lower().replace(" vs ", " v ")
            b = c["match"].lower()
            if a.split(" v ")[0][:6] in b and (a.split(" v ")[-1][:6] in b):
                return e
    return None


def apply_veto_gate(candidates: list, dossier: dict | None) -> list:
    """Stage 2. Each candidate must be explicitly cleared by the dossier to become APPROVED.

    Dossier entry format (per match):
      {"event_id": "...", "checked": true,
       "flags":   [{"flag": "YOUTH_OR_HEAVY_ROTATION", "selections": ["1X"], "note": "..."}],
       "boosters":[{"flag": "NEUTRAL_VENUE_FAV_PENALTY", "selections": ["X2"], "note": "..."}],
       "notes": "..."}
    A flag without "selections" applies to every selection on that match.
    """
    out = []
    for c in candidates:
        c = dict(c)
        c.setdefault("status", "PENDING_TEAM_NEWS")
        c["veto_reasons"], c["boosters"], c["confidence"] = [], [], 0
        entry = _dossier_lookup(dossier, c) if dossier else None
        # automatic reverse-steam warning from odds drift (needs dossier confirmation to veto)
        drift = c.get("drift_since_baseline")
        if drift is not None and drift >= T["reverse_steam_drift"]:
            c["warnings"] = [f"selection drifted out {c['baseline_odds']} -> {c['odds']} (+{drift})"]
        if not entry or not entry.get("checked", True):
            c["status"] = "PENDING_TEAM_NEWS"
            out.append(c); continue
        for f in entry.get("flags", []) or []:
            sels = f.get("selections")
            if sels and c["selection"] not in sels:
                continue
            if f.get("flag") in HARD_VETO_FLAGS:
                c["veto_reasons"].append(f"{f['flag']}: {f.get('note', HARD_VETO_FLAGS[f['flag']])}")
        for b in entry.get("boosters", []) or []:
            sels = b.get("selections")
            if sels and c["selection"] not in sels:
                continue
            if b.get("flag") in BOOSTER_FLAGS:
                c["boosters"].append(f"{b['flag']}: {b.get('note', '')}".rstrip(": "))
                c["confidence"] += BOOSTER_FLAGS[b["flag"]]
        # cup totals picks must have an explicit cup-profile clearance
        if "NEEDS_CUP_PROFILE_CHECK" in c.get("tags", []) and not entry.get("cup_profile_checked"):
            c["status"] = "PENDING_TEAM_NEWS"
            c["warnings"] = c.get("warnings", []) + ["cup totals pick: cup scoring profile not checked"]
            out.append(c); continue
        c["status"] = "VETOED" if c["veto_reasons"] else "APPROVED"
        if entry.get("notes"):
            c["team_news_notes"] = entry["notes"]
        out.append(c)
    return out


def _dossier_entries(dossier):
    if not dossier:
        return []
    entries = dossier.get("matches", dossier) if isinstance(dossier, dict) else dossier
    if isinstance(entries, dict):
        out = []
        for k, v in entries.items():
            if isinstance(v, dict):
                v = dict(v); v.setdefault("event_id", k); out.append(v)
        return out
    return [e for e in (entries or []) if isinstance(e, dict)]


def cup_rotation_pivot(legs: list, dossier: dict | None, matches: dict | None) -> tuple[list, list]:
    """v1.1 Stage 2 CUP ROTATION GOALS PIVOT (Joe, 22 Dec 2026).

    In a cup match (competition name keyword, or `is_cup: true` on the match / dossier entry) where the
    team-news dossier confirms heavy rotation (YOUTH_OR_HEAVY_ROTATION or CUP_TOTALS_MISMATCH):
      1. VETO Under 2.5 and any fragile side pick (1X2 1/X/2, Double Chance 1X/X2/12) on that match.
      2. PIVOT to goals: Over 2.5 if O2.5 >= 1.35; otherwise GG if O2.5 < 1.35 and GG >= 1.45.
         Requires 1X2 vig <= 9.5%. Pivot leg: rules [RULE_CUP_ROTATION_GOALS], status APPROVED,
         tier CORE if both teams rotate or the cup totals history confirms overs, else VALUE.
    Returns (updated legs, pivot legs).
    """
    matches = dict(matches or {})
    for l in legs:  # fall back to context stored on candidates (saved stage1 files from v1.1)
        if l.get("match_markets") and l["event_id"] not in matches:
            matches[l["event_id"]] = l["match_markets"]
    legs = [dict(l) for l in legs]
    pivots = []
    for e in _dossier_entries(dossier):
        eid = e.get("event_id")
        ctx = matches.get(eid)
        if not ctx or not e.get("checked", True):
            continue
        cup = bool(ctx.get("cup") or e.get("is_cup"))
        rot_flags = [f for f in (e.get("flags") or []) if f.get("flag") in CUP_ROTATION_FLAGS]
        if not cup or not rot_flags:
            continue
        trig = sorted({f["flag"] for f in rot_flags})
        # 1. veto fragile legs on this match
        vetoed_here = []
        for l in legs:
            if l["event_id"] != eid:
                continue
            if l["selection"] == "U2.5" or l["selection"] in FRAGILE_SIDE_SELECTIONS:
                l.setdefault("veto_reasons", [])
                l["veto_reasons"].append(
                    f"CUP_ROTATION_GOALS_PIVOT: cup tie with confirmed rotation ({', '.join(trig)}); "
                    f"{'Under 2.5' if l['selection']=='U2.5' else 'fragile side pick'} vetoed, pivot to goals")
                l["status"] = "VETOED"
                vetoed_here.append(l["selection_label"])
        # 2. pivot selection
        vig = ctx.get("vig_1x2_pct")
        o25, gg = ctx.get("O2.5"), ctx.get("GG")
        pick, why = None, None
        if vig is None or vig > T["P_max_1x2_vig_pct"]:
            why = f"no pivot: 1X2 vig {vig}% > {T['P_max_1x2_vig_pct']}% or missing"
        elif _ok(o25) and float(o25) >= T["P_o25_min_odds"]:
            pick = "O2.5"
        elif _ok(o25) and float(o25) < T["P_o25_min_odds"] and _ok(gg) and float(gg) >= T["P_gg_min_odds"]:
            pick = "GG"
        else:
            why = f"no pivot: O2.5 {o25} < {T['P_o25_min_odds']} and GG {gg} < {T['P_gg_min_odds']} (or missing)"
        both_rotating = bool(e.get("both_teams_rotating")) or any(
            b.get("flag") == "OPPONENT_ROTATION" for b in (e.get("boosters") or []))
        cup_totals_confirm = "CUP_TOTALS_MISMATCH" in trig or bool(e.get("cup_totals_confirm_over"))
        tier = "CORE" if (both_rotating or cup_totals_confirm) else "VALUE"
        info = {"event_id": eid, "match": ctx.get("match"), "kickoff_gmt": ctx.get("kickoff_gmt"),
                "trigger_flags": trig, "vetoed_on_match": vetoed_here,
                "booked_legs_on_match": [f"{l['selection_label']} @ {l['odds']} [{l['status']}]"
                                         for l in legs if l["event_id"] == eid]}
        if not pick:
            info.update({"pivot": None, "note": why})
            pivots.append(info); continue
        odds = float(ctx[pick])
        fair = ctx.get("fair_O2.5") if pick == "O2.5" else ctx.get("fair_GG")
        # keep an existing goals leg on this match rather than duplicating it
        existing = [l for l in legs if l["event_id"] == eid and l["selection"] == pick]
        tier_basis = []
        if both_rotating: tier_basis.append("both teams rotating")
        if cup_totals_confirm: tier_basis.append("cup totals history confirms overs")
        pivot_leg = {
            "event_id": eid, "kickoff_gmt": ctx.get("kickoff_gmt"), "match": ctx.get("match"),
            "league": ctx.get("league"), "cup": True,
            "selection": pick, "selection_label": pick, "odds": odds,
            "fair_implied_prob": round(fair, 4) if fair is not None else None,
            "model_prob": None, "edge_pct": 0.0,
            "rules": ["RULE_CUP_ROTATION_GOALS"], "confluence_count": 1, "tier": tier,
            "tier_basis": tier_basis or ["single-side rotation"],
            "tags": ["RULE_CUP_ROTATION_GOALS"], "class": None, "conflicts": [],
            "details": [f"cup tie with confirmed rotation ({', '.join(trig)}); "
                         + (f"O2.5 @ {o25} >= {T['P_o25_min_odds']}" if pick == "O2.5"
                            else f"O2.5 @ {o25} < {T['P_o25_min_odds']}, GG @ {gg} >= {T['P_gg_min_odds']}")
                         + f"; 1X2 vig {vig}%"],
            "veto_reasons": [], "boosters": [], "confidence": 0,
            "status": "APPROVED",
            "replaces": vetoed_here,
            "sporty": {"eventId": eid, **SPORTY_IDS[pick]},
        }
        if existing:
            for l in existing:
                if l["status"] != "VETOED":
                    l["status"] = "APPROVED"
                    l["tags"] = sorted(set(l.get("tags", [])) | {"RULE_CUP_ROTATION_GOALS"})
            pivot_leg = dict(existing[0]); pivot_leg["replaces"] = vetoed_here
        else:
            legs.append(pivot_leg)
        info.update({"pivot": pivot_leg, "note": "pivoted"})
        pivots.append(info)
    return legs, pivots


def build_slip(legs: list) -> dict:
    """One leg per match: highest tier, then confluence, then edge."""
    order = {"CORE": 0, "VALUE": 1, "BANKER": 2}
    best = {}
    for l in legs:
        k = l["event_id"]
        key = (order[l["tier"]], -l["confluence_count"], -l["confidence"] if "confidence" in l else 0, -l["edge_pct"])
        if k not in best or key < best[k][0]:
            best[k] = (key, l)
    chosen = sorted((v[1] for v in best.values()), key=lambda l: l["kickoff_gmt"] or "")
    total = 1.0
    for l in chosen:
        total *= l["odds"]
    return {"legs": chosen, "n_legs": len(chosen), "total_odds": round(total, 2)}


# ----------------------------------------------------------------------------------------------
# Grading helpers
# ----------------------------------------------------------------------------------------------
def grade(sel, score):
    if not score or "-" not in str(score):
        return None
    try:
        h, a = [int(x.strip()) for x in str(score).split("(")[0].split("-")[:2]]
    except ValueError:
        return None
    res = {"1X": h >= a, "X2": a >= h, "12": h != a, "1": h > a, "2": a > h, "X": h == a,
           "GG": h > 0 and a > 0, "NG": h == 0 or a == 0, "O2.5": h + a > 2.5, "U2.5": h + a < 2.5}
    return res.get(sel)


# ----------------------------------------------------------------------------------------------
# SportyBet GH live fetch (reuses build_today.py: catalogue + Sportradar stats)
# ----------------------------------------------------------------------------------------------
def _pct(rows, fn):
    return round(100.0 * sum(1 for r in rows if fn(r)) / len(rows), 1) if rows else None


def _block(rows):
    """rows: list of [gf, ga] -> stats block in snapshot format."""
    if not rows:
        return {"n": 0}
    w = sum(1 for g, a in rows if g > a); d = sum(1 for g, a in rows if g == a); l = len(rows) - w - d
    return {"n": len(rows), "w": w, "d": d, "l": l, "record": f"{w}W-{d}D-{l}L",
            "o25_pct": _pct(rows, lambda r: r[0] + r[1] > 2.5),
            "gg_pct": _pct(rows, lambda r: r[0] > 0 and r[1] > 0),
            "fts_pct": _pct(rows, lambda r: r[0] == 0),
            "cs_pct": _pct(rows, lambda r: r[1] == 0)}


def live_matches(after_hhmm: str | None = None) -> tuple[list, dict]:
    sys.path.insert(0, HERE)
    import build_today as bt  # noqa: E402  (uses SportyBet GH catalogue + Sportradar lastx/versus)
    now = datetime.now(timezone.utc)
    events = bt.fetch_catalogue()
    out, seen = [], set()
    for t, e in events:
        dt = datetime.fromtimestamp(e["estimateStartTime"] / 1000, timezone.utc)
        horizon = now + timedelta(hours=36)
        if dt <= now or dt > horizon or e["eventId"] in seen:
            continue
        if after_hhmm and dt.strftime("%H:%M") < after_hhmm:
            continue
        if str(e.get("matchStatus", "")).lower() not in ("not start", "0", ""):
            continue
        blob = f"{t.get('categoryName','')} {t.get('name','')} {e.get('homeTeamName','')} {e.get('awayTeamName','')}".lower()
        if any(token in blob for token in ("simulated", "srl", "virtual", "esoccer", "e-soccer")):
            continue
        seen.add(e["eventId"])
        prices, _ = bt.market_prices(e)
        dc = bt.dc_prices(e)
        odds = {"1x2": {k: prices[v] for k, v in (("H", "HOME_WIN"), ("D", "DRAW"), ("A", "AWAY_WIN")) if v in prices},
                "dc": dc,
                "ou": {k: prices[v] for k, v in (("O2.5", "OVER_2.5"), ("U2.5", "UNDER_2.5")) if v in prices},
                "btts": {k: prices[v] for k, v in (("GG", "GG"), ("NG", "NO_GG")) if v in prices}}
        hu, au = bt.uid(e["homeTeamId"]), bt.uid(e["awayTeamId"])
        ko = e["estimateStartTime"] / 1000
        stats = {}
        try:
            hr = bt.completed_rows(bt.lastx(hu), hu, ko)
            ar = bt.completed_rows(bt.lastx(au), au, ko)
            stats["home_overall"] = _block([[r[2], r[3]] for r in hr[:10]])
            stats["away_overall"] = _block([[r[2], r[3]] for r in ar[:10]])
            stats["home_at_home"] = _block([[r[2], r[3]] for r in hr if r[1]][:10])
            stats["away_at_away"] = _block([[r[2], r[3]] for r in ar if not r[1]][:10])
            h2h = []
            for mm in bt.versus(hu, au):
                if mm.get("canceled") or mm.get("postponed") or mm.get("walkover"):
                    continue
                uts = (mm.get("time") or {}).get("uts") or 0
                if not uts or uts >= ko:
                    continue
                ft = (mm.get("periods") or {}).get("ft") or mm.get("result") or {}
                try:
                    fh, fa = int(ft["home"]), int(ft["away"])
                except Exception:
                    continue
                mh = str(mm["teams"]["home"].get("uid", mm["teams"]["home"].get("_id")))
                h2h.append((uts, fh, fa) if mh == hu else (uts, fa, fh))
            h2h.sort(key=lambda r: -r[0]); h2h = h2h[:10]
            stats["h2h"] = {"n": len(h2h), "home_w": sum(1 for r in h2h if r[1] > r[2]),
                            "draws": sum(1 for r in h2h if r[1] == r[2]),
                            "away_w": sum(1 for r in h2h if r[1] < r[2])}
        except Exception as ex:  # stats feed failure -> match is skipped for missing stats
            stats["errors"] = [str(ex)]
        cat = t.get("categoryName", "")
        out.append({"event_id": e["eventId"], "kickoff_gmt": dt.strftime("%H:%M"), "country": cat,
                    "league": t.get("name", ""), "home": e["homeTeamName"], "away": e["awayTeamName"],
                    "odds": odds, "stats": stats})
    out.sort(key=lambda m: m["kickoff_gmt"])
    return out, {"fetched_at": now.isoformat(), "catalogue_events": len(events)}


# ----------------------------------------------------------------------------------------------
# Booking (SportyBet GH shareCode API, same endpoints as Betspapa bookers.mjs)
# ----------------------------------------------------------------------------------------------
SHARE_URL = "https://www.sportybet.com/api/gh/orders/share"


def _http_json(method, url, body=None):
    from http_client import get_json, post_json
    if method == "POST":
        return post_json(url, body or {}, timeout=20)
    return get_json(url, timeout=20)


def book_legs(legs: list, allow_unvetted=False, dry_run=False) -> dict:
    bad = [l for l in legs if l.get("status") != "APPROVED"]
    if bad and not allow_unvetted:
        raise SystemExit("BOOKING REFUSED: %d leg(s) not APPROVED by the team-news veto gate: %s" % (
            len(bad), "; ".join(f"{l['match']} {l['selection_label']} [{l.get('status')}]" for l in bad)))
    sels = [{"eventId": l["sporty"]["eventId"], "marketId": l["sporty"]["marketId"],
             "specifier": l["sporty"]["specifier"], "outcomeId": l["sporty"]["outcomeId"]} for l in legs]
    if dry_run:
        return {"dry_run": True, "request_body": {"selections": sels}, "unvetted_legs": len(bad)}
    resp = _http_json("POST", SHARE_URL, {"selections": sels})
    code = ((resp or {}).get("data") or {}).get("shareCode")
    result = {"bizCode": resp.get("bizCode"), "shareCode": code, "response": resp}
    if code:
        look = _http_json("GET", f"{SHARE_URL}/{code}")
        outs = ((look.get("data") or {}).get("outcomes")) or []
        got = {(o.get("eventId"), str(o.get("marketId") or ""), str(o.get("outcomeId") or "")) for o in
               (((look.get("data") or {}).get("ticket") or {}).get("selections") or [])}
        result["lookup"] = look
        result["verified"] = look.get("bizCode") == 10000 and (
            not got or all((s["eventId"], s["marketId"], s["outcomeId"]) in got for s in sels))
        result["link"] = f"https://www.sportybet.com/gh/?shareCode={code}"
    return result


# ----------------------------------------------------------------------------------------------
# IO helpers & printing
# ----------------------------------------------------------------------------------------------
def _save(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
    return path


def _load(path):
    with open(path) as f:
        return json.load(f)


def print_candidates(cands, title):
    print(f"\n{title} ({len(cands)})")
    print("-" * len(title))
    for c in cands:
        extra = f" [{', '.join(c['tags'])}]" if c.get("tags") else ""
        conf = f" conflicts: {', '.join(c['conflicts'])}" if c.get("conflicts") else ""
        print(f"  {c['kickoff_gmt']}  {c['match']}  ->  {c['selection_label']} @ {c['odds']}  "
              f"| {c['tier']} | rules {', '.join(c['rules'])} (confluence {c['confluence_count']}) "
              f"| edge {c['edge_pct']:+.1f}pp | {c['status']}{extra}{conf}")
        for d in c["details"]:
            print(f"        - {d}")
        for v in c.get("veto_reasons", []):
            print(f"        x VETO {v}")
        for b in c.get("boosters", []):
            print(f"        + {b}")
        for w in c.get("warnings", []) or []:
            print(f"        ! {w}")


# ----------------------------------------------------------------------------------------------
# Backtest: 22 Dec 2026
# ----------------------------------------------------------------------------------------------
DEC22_DOSSIER = {
    "date_gmt": "2026-12-22",
    "source": "evening_evidence_investigation_2026-12-22.json (17:45-17:50 GMT team-news check)",
    "matches": [
        {"event_id": "sr:match:77192576", "match": "Barnet vs Leicester", "checked": True,
         "flags": [
             {"flag": "YOUTH_OR_HEAVY_ROTATION", "selections": ["1X", "1"],
              "note": "Barnet depleted (Tshimanga, Comley, Nik Tavares, Kane Smith out; 6 subs at Grimsby); Brennan: 'we'll probably play some young players'."},
             {"flag": "LOW_MOTIVATION_CUP", "selections": ["1X", "1"],
              "note": "Brennan called the EFL Trophy tie 'a disastrous fixture'."}],
         "boosters": [{"flag": "OPPONENT_ROTATION", "selections": ["1X"],
                       "note": "Leicester illness/rotation expected (outweighed by Barnet's own depletion)."}]},
        {"event_id": "sr:match:77192592", "match": "Notts County vs Blackpool", "checked": True,
         "cup_profile_checked": True,
         "flags": [{"flag": "CUP_TOTALS_MISMATCH", "selections": ["U2.5"],
                    "note": "All 7 Blackpool cup ties this season averaged over 2.5 goals; conceded 2 in each Trophy group game."}]},
        {"event_id": "sr:match:77795348", "match": "Caernarfon vs Haverfordwest", "checked": True,
         "boosters": [{"flag": "NEUTRAL_VENUE_FAV_PENALTY", "selections": ["X2"],
                       "note": "Rearranged tie moved to neutral Llandudno; abandoned 5 Dec tie was 2-1 Haverfordwest."}]},
        {"event_id": "sr:match:75360192", "match": "Inter vs Lazio", "checked": True,
         "boosters": [{"flag": "SHARP_STEAM_CONFIRMATION", "selections": ["X2"],
                       "note": "Lazio steamed 4.41 -> 4.07 in a 2.08% vig market."}],
         "notes": "Lazio CB depth thin (Sutalo out, Doekhi doubtful) - noted risk, not a confirmed 2-CB crisis."},
        {"event_id": "sr:match:77653766", "match": "Mansfield vs Leyton Orient", "checked": True,
         "notes": "Neither side expected to rotate; Mansfield missing Bolton, Hewitt, Maris."},
        {"event_id": "sr:match:73463782", "match": "National Bank vs El Qanah", "checked": True,
         "notes": "No adverse team news found."},
        {"event_id": "sr:match:72531088", "match": "Sporting vs Estoril", "checked": True,
         "notes": "Sporting only missing Maxi Araujo (suspended); Estoril bottom, league-low 8 goals."},
        {"event_id": "sr:match:72531078", "match": "Braga vs Academico de Viseu", "checked": True,
         "notes": "Primeira Liga; Braga missing CBs Niakate and Lagerbielke."},
        {"event_id": "sr:match:76969968", "match": "West Ham U21 vs Millwall U21", "checked": True,
         "notes": "Booked leg (FU172W/8L76AC); no adverse team news recorded on 22 Dec."},
        {"event_id": "sr:match:75049154", "match": "CR Belouizdad vs JS Kabylie", "checked": True,
         "notes": "Booked leg (FU172W/8L76AC); no adverse team news recorded on 22 Dec."},
        {"event_id": "sr:match:111111114793900", "match": "Wroxham vs Hashtag United", "checked": True,
         "notes": "No Hashtag news; Wroxham new manager/signings."},
    ],
}


def load_dec22():
    eve = _load(os.path.join(HERE, "evening_odds_picks_2026-12-22.json"))
    rem = _load(os.path.join(HERE, "remaining_odds_analysis_2026-12-22.json"))
    inv = _load(os.path.join(HERE, "evening_evidence_investigation_2026-12-22.json"))
    graded = {}
    gp = os.path.join(HERE, "graded_results_2026-12-22.json")
    if os.path.exists(gp):
        graded = _load(gp).get("matches", {})
    evening_ids = {m["event_id"] for m in eve["matches"]}
    day = []  # full day: morning snapshot for earlier games + 17:30 snapshot for the evening slate
    for m in rem["matches"]:
        if m["event_id"] not in evening_ids:
            day.append(m)
    day.extend(eve["matches"])
    day.sort(key=lambda m: m["kickoff_gmt"])
    return day, eve["matches"], inv, graded


SEL_MAP = {("GG/NG", "Yes"): "GG", ("GG/NG", "GG (Yes)"): "GG", ("GG/NG", "NG (No)"): "NG",
           ("Double Chance", "Home or Draw"): "1X", ("Double Chance", "Draw or Away"): "X2",
           ("Over/Under", "Over 2.5"): "O2.5", ("Over/Under", "Under 2.5"): "U2.5",
           ("Over/Under total=2.5", "Over 2.5"): "O2.5", ("Over/Under total=2.5", "Under 2.5"): "U2.5",
           ("Over/Under 2.5", "Over 2.5"): "O2.5", ("Over/Under 2.5", "Under 2.5"): "U2.5",
           ("1X2", "Home"): "1", ("1X2", "Away"): "2"}


def audit_booked_legs(day, stage1_cands, dossier, graded):
    """Replay every leg booked on 22 Dec through Stage 1 rules + Stage 2 veto gate (audit only)."""
    by_id = {m["event_id"]: normalise(m) for m in day}
    s1 = {(c["event_id"], c["selection"]): c for c in stage1_cands}
    legs, seen = [], set()
    for fn in ("booked_value_slips_2026-12-22.json", "booked_evening_slips_2026-12-22.json",
               "booked_evidence_slips_2026-12-22.json"):
        fp = os.path.join(HERE, fn)
        if not os.path.exists(fp):
            continue
        for slip in _load(fp).get("slips", []):
            for x in slip.get("selections", []):
                sel = SEL_MAP.get((x.get("market"), x.get("selection")))
                if sel is None and x.get("market") == "Double Chance":
                    sel = "X2" if "X2" in str(x.get("selection")) else "1X"
                key = (x["event_id"], sel)
                if sel is None or key in seen:
                    continue
                seen.add(key)
                mv = by_id.get(x["event_id"])
                if not mv:
                    continue
                c = s1.get(key)
                if c:
                    leg = dict(c)
                else:
                    odds = x.get("booked_odds") or price_of(mv, sel)
                    vig = vig_engine(mv["odds"])
                    leg = {"event_id": x["event_id"], "kickoff_gmt": x.get("kickoff_gmt"), "match": mv["match"],
                           "selection": sel, "selection_label": selection_label(mv, sel), "odds": odds,
                           "rules": [], "confluence_count": 0, "tier": "-", "edge_pct": 0.0, "tags": [],
                           "details": [], "stage1_skip": vig["skip_reasons"]}
                legs.append(leg)
    legs = apply_veto_gate(legs, dossier)
    for l in legs:
        g = graded.get(l["event_id"], {})
        r = grade(l["selection"], g.get("score")) if str(g.get("status", "")).startswith("FT") else None
        l["score"] = g.get("score")
        l["result"] = "HIT" if r else ("MISS" if r is False else "PENDING")
    legs.sort(key=lambda l: l["kickoff_gmt"] or "")
    return legs


def backtest_dec22():
    day, eve, inv, graded = load_dec22()
    print(f"BetEX {MODEL_VERSION} -- backtest 2026-12-22")
    print(f"Full-day slate: {len(day)} fixtures (13:14 snapshot for pre-18:00 games, 17:30 snapshot for the evening slate)")
    s1 = stage1_scan(day)
    print(f"Skipped by vig/market/stats filter: {len(s1['skipped'])}")
    for s in s1["skipped"]:
        print(f"  {s['kickoff_gmt']}  {s['match']} ({s['league']}): {'; '.join(s['skip_reasons'])}")
    print_candidates(s1["candidates"], "STAGE 1 candidates (full day)")

    # Stage 2 with the investigation dossier
    s2 = apply_veto_gate(s1["candidates"], DEC22_DOSSIER)
    s2, pivots = cup_rotation_pivot(s2, DEC22_DOSSIER, s1.get("matches"))
    print_candidates([c for c in s2 if c["status"] == "VETOED"], "STAGE 2 VETOED")
    print_candidates([c for c in s2 if c["status"] == "APPROVED"], "STAGE 2 APPROVED (team news checked)")
    print_candidates([c for c in s2 if c["status"] == "PENDING_TEAM_NEWS"], "STAGE 2 still PENDING_TEAM_NEWS (no dossier entry)")

    # Scorecard
    print("\nSCORECARD (graded_results_2026-12-22.json; Sporting v Estoril may still be live)")
    hits = miss = pend = 0
    for c in s2:
        g = graded.get(c["event_id"], {})
        r = grade(c["selection"], g.get("score")) if str(g.get("status", "")).startswith("FT") else None
        res = "HIT" if r else ("MISS" if r is False else f"PENDING ({g.get('score', 'n/a')} {g.get('status', '')})".strip())
        if r is True: hits += 1
        elif r is False: miss += 1
        else: pend += 1
        c["result"] = res
        c["score"] = g.get("score")
        print(f"  {c['kickoff_gmt']}  {c['match']}: {c['selection_label']} @ {c['odds']}  [{c['status']}]  "
              f"score {g.get('score', 'n/a')}  -> {res}")

    approved = [c for c in s2 if c["status"] == "APPROVED"]
    core_approved = [c for c in approved if "RULE_CUP_ROTATION_GOALS" not in c.get("rules", [])]
    slip = build_slip(core_approved)
    print(f"\nCORE STAGE 1 -> STAGE 2 APPROVED SLIP (one leg per match): {slip['n_legs']} legs, total odds {slip['total_odds']}")
    for l in slip["legs"]:
        print(f"  {l['kickoff_gmt']}  {l['match']} -- {l['selection_label']} @ {l['odds']}  [{l['tier']}]  -> {l.get('result')}")

    # v1.1 cup-rotation goals pivot
    print("\nCUP-ROTATION GOALS PIVOT (v1.1, RULE_CUP_ROTATION_GOALS)")
    print("----------------------------------------------------")
    if not pivots:
        print("  no cup matches with confirmed rotation in the dossier")
    pivot_legs = []
    booked_all = audit_booked_legs(day, s1["candidates"], DEC22_DOSSIER, graded)
    booked_all, _ = cup_rotation_pivot(booked_all, DEC22_DOSSIER, s1.get("matches"))
    for pv in pivots:
        pv["booked_legs_on_match"] = [f"{l['selection_label']} @ {l['odds']} [{l['status']}]"
                                     for l in booked_all if l["event_id"] == pv["event_id"]
                                     and "RULE_CUP_ROTATION_GOALS" not in l.get("rules", [])]
        pv["vetoed_on_match"] = [f"{l['selection_label']} @ {l['odds']}" for l in booked_all
                                if l["event_id"] == pv["event_id"] and l["status"] == "VETOED"] or pv["vetoed_on_match"]
        print(f"  {pv['kickoff_gmt']}  {pv['match']}  | rotation flags: {', '.join(pv['trigger_flags'])}")
        print(f"        booked legs on this match: {'; '.join(pv['booked_legs_on_match']) or 'none'}")
        print(f"        vetoed on this match (team-news gate + pivot): {', '.join(pv['vetoed_on_match']) or 'none'}")
        pl = pv.get("pivot")
        if pl:
            g = graded.get(pl["event_id"], {})
            rr = grade(pl["selection"], g.get("score")) if str(g.get("status", "")).startswith("FT") else None
            pl["score"] = g.get("score")
            pl["result"] = "HIT" if rr else ("MISS" if rr is False else "PENDING")
            pivot_legs.append(pl)
            print(f"        -> PIVOT {pl['selection_label']} @ {pl['odds']}  [{pl['tier']}: {', '.join(pl.get('tier_basis', []))}]  "
                  f"score {g.get('score', 'n/a')} -> {pl['result']}")
            for d in pl.get("details", []):
                print(f"           - {d}")
        else:
            print(f"        -> {pv['note']}")
    core_plus = build_slip(approved + pivot_legs)
    print(f"\nAPPROVED SLIP + CUP-ROTATION PIVOTS (one leg per match): {core_plus['n_legs']} legs, total odds {core_plus['total_odds']}")
    for l in core_plus["legs"]:
        print(f"  {l['kickoff_gmt']}  {l['match']} -- {l['selection_label']} @ {l['odds']}  [{l['tier']}]"
              f"{'  (pivot)' if 'RULE_CUP_ROTATION_GOALS' in l.get('rules', []) else ''}  -> {l.get('result')}")

    # Audit: every leg booked on 22 Dec, replayed through the veto gate
    audit = audit_booked_legs(day, s1["candidates"], DEC22_DOSSIER, graded)
    audit, audit_pivots = cup_rotation_pivot(audit, DEC22_DOSSIER, s1.get("matches"))
    for l in audit:
        g = graded.get(l["event_id"], {})
        rr = grade(l["selection"], g.get("score")) if str(g.get("status", "")).startswith("FT") else None
        l["score"] = g.get("score")
        l["result"] = "HIT" if rr else ("MISS" if rr is False else "PENDING")
    print("\nAUDIT OF ALL LEGS BOOKED ON 22 DEC (Stage 1 surfaced? / Stage 2 gate / result)")
    for l in audit:
        src = ", ".join(l["rules"]) if l["rules"] else "not surfaced by Stage 1"
        why = ("; ".join(l.get("veto_reasons", []))) or ""
        print(f"  {l['kickoff_gmt']}  {l['match']}: {l['selection_label']} @ {l['odds']}  | {src}  | gate {l['status']}"
              f"  | {l['score']} -> {l['result']}" + (f"  | {why}" if why else ""))

    # booking safety lock check (no network call)
    lock_ok = False
    try:
        book_legs([c for c in s2 if c["status"] != "APPROVED"][:1] or [{"status": "VETOED", "match": "x", "selection_label": "x"}],
                  dry_run=True)
    except SystemExit as e:
        lock_ok = True
        print(f"\nSafety lock check: {e}")

    os.makedirs(RUNS, exist_ok=True)
    _save(os.path.join(RUNS, "2026-12-22_dec22_veto_dossier.json"), DEC22_DOSSIER)
    _save(os.path.join(RUNS, "2026-12-22_backtest_stage1.json"),
          {"model": MODEL_VERSION, "thresholds": T, **s1})
    path = _save(os.path.join(RUNS, "2026-12-22_backtest_approved.json"),
                 {"model": MODEL_VERSION, "dossier": DEC22_DOSSIER["source"], "legs": s2,
                  "approved_slip": core_plus, "core_approved_slip": slip, "cup_rotation_pivots": pivots,
                  "approved_plus_pivot_slip": core_plus, "booked_legs_audit": audit, "scorecard": {"hit": hits, "miss": miss, "pending": pend},
                  "booking_lock_verified": lock_ok})
    print(f"\nSaved: {path}")
    return 0


# ----------------------------------------------------------------------------------------------
# CLI
# ----------------------------------------------------------------------------------------------
def main(argv=None):
    ap = argparse.ArgumentParser(description="BetEX Pricing Edge v1")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--scan-live", action="store_true")
    g.add_argument("--apply-veto", nargs=2, metavar=("STAGE1_JSON", "VETO_JSON"))
    g.add_argument("--book", metavar="APPROVED_JSON")
    g.add_argument("--backtest-dec22", action="store_true")
    g.add_argument("--make-veto-template", metavar="STAGE1_JSON")
    ap.add_argument("--after", help="scan-live: only kickoffs at/after HH:MM GMT")
    ap.add_argument("--dry-run", action="store_true", help="book: build request, do not call SportyBet")
    ap.add_argument("--allow-unvetted", action="store_true", help="book: dry-run testing only")
    a = ap.parse_args(argv)
    os.makedirs(RUNS, exist_ok=True)
    today = datetime.now(GHANA).date().isoformat()

    if a.backtest_dec22:
        return backtest_dec22()

    if a.scan_live:
        matches, meta = live_matches(a.after)
        s1 = stage1_scan(matches)
        path = _save(os.path.join(RUNS, f"{today}_stage1.json"),
                     {"model": MODEL_VERSION, "date_gmt": today, **meta, "thresholds": T,
                      "fixtures_scanned": len(matches), **s1})
        print(f"{MODEL_VERSION}: scanned {len(matches)} upcoming fixtures; skipped {len(s1['skipped'])}")
        print_candidates(s1["candidates"], "STAGE 1 shortlist -- PENDING_TEAM_NEWS (vet before kickoff)")
        print(f"\nSaved {path}\nNext: python3 {os.path.basename(__file__)} --apply-veto {path} <veto.json>")
        return 0

    if a.make_veto_template:
        s1 = _load(a.make_veto_template)
        seen, entries = set(), []
        for c in s1["candidates"]:
            if c["event_id"] in seen:
                continue
            seen.add(c["event_id"])
            entries.append({"event_id": c["event_id"], "match": c["match"], "kickoff_gmt": c["kickoff_gmt"],
                            "checked": False, "cup_profile_checked": False, "flags": [], "boosters": [],
                            "notes": "", "selections_to_vet": []})
        for c in s1["candidates"]:
            for e in entries:
                if e["event_id"] == c["event_id"]:
                    e["selections_to_vet"].append(c["selection"])
        out = a.make_veto_template.replace("_stage1.json", "_veto_template.json")
        _save(out, {"hard_veto_flags": list(HARD_VETO_FLAGS), "booster_flags": list(BOOSTER_FLAGS), "matches": entries})
        print(f"Saved {out}")
        return 0

    if a.apply_veto:
        s1_path, veto_path = a.apply_veto
        s1 = _load(s1_path)
        dossier = _load(veto_path)
        legs = apply_veto_gate(s1["candidates"], dossier)
        legs, pivots = cup_rotation_pivot(legs, dossier, s1.get("matches"))
        date = s1.get("date_gmt", today)
        approved = [l for l in legs if l["status"] == "APPROVED"]
        path = _save(os.path.join(RUNS, f"{date}_approved.json"),
                     {"model": MODEL_VERSION, "date_gmt": date, "stage1": s1_path, "veto_file": veto_path,
                      "legs": legs, "cup_rotation_pivots": pivots, "approved_slip": build_slip(approved)})
        for st in ("APPROVED", "VETOED", "PENDING_TEAM_NEWS"):
            print_candidates([l for l in legs if l["status"] == st], st)
        for pv in pivots:
            pl = pv.get("pivot")
            print(f"\nCUP-ROTATION PIVOT {pv['kickoff_gmt']} {pv['match']}: vetoed {', '.join(pv['vetoed_on_match']) or 'none'} -> "
                  + (f"{pl['selection_label']} @ {pl['odds']} [{pl['tier']}] APPROVED" if pl else pv["note"]))
        slip = build_slip(approved)
        print(f"\nApproved slip: {slip['n_legs']} legs, total odds {slip['total_odds']}")
        print(f"Saved {path}")
        return 0

    if a.book:
        data = _load(a.book)
        legs = data.get("approved_slip", {}).get("legs") or [l for l in data.get("legs", []) if l.get("status") == "APPROVED"]
        if not legs:
            print("Nothing to book: no APPROVED legs.")
            return 1
        if a.allow_unvetted and not a.dry_run:
            print("--allow-unvetted is permitted only together with --dry-run.")
            return 2
        res = book_legs(legs, allow_unvetted=a.allow_unvetted, dry_run=a.dry_run)
        audit = {"model": MODEL_VERSION, "booked_at": datetime.now(timezone.utc).isoformat(),
                 "source": a.book, "legs": [{k: l.get(k) for k in ("kickoff_gmt", "match", "selection_label", "odds", "status")} for l in legs],
                 "result": res}
        path = _save(os.path.join(RUNS, f"{data.get('date_gmt', today)}_booking_audit.json"), audit)
        print(json.dumps({k: v for k, v in res.items() if k not in ("response", "lookup")}, indent=1))
        print(f"Audit saved {path}")
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
