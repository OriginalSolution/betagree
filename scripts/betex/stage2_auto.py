"""Deterministic Stage 2 runner for hourly CI.

Builds a team-news dossier from live odds drift, cup profile, and optional
public news/lineup snippets, then reuses pricing_edge_v1 veto + cup pivot.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone

from http_client import get_json
from pricing_edge_v1 import (
    CUP_ROTATION_FLAGS,
    T,
    apply_previous_run_guards,
    apply_veto_gate,
    cup_rotation_pivot,
    is_cup,
)

ROTATION_RE = re.compile(
    r"\b(youth|rotated|rotation|reserves?|academy|fringe|u1[89]|u2[0-3]|heavily rotated)\b",
    re.I,
)
MOTIVATION_RE = re.compile(
    r"\b(disastrous fixture|nothing to play for|dead rubber|treats? the tie as a distraction)\b",
    re.I,
)
INJURY_RE = re.compile(
    r"\b(centre[- ]backs?|center[- ]backs?|defensive unit).{0,40}\b(out|injured|missing|sidelined)\b",
    re.I,
)
OPPONENT_INJURY_RE = re.compile(
    r"\b(\d+\s+)?(absentees?|injur(?:y|ies)|sidelined|missing players?|out injured)\b",
    re.I,
)
NEWS_TIMEOUT = 4


def load_previous_feed(path):
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path) as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def load_previous_odds(path):
    data = load_previous_feed(path)
    out = {}
    for leg in data.get("legs") or []:
        key = (leg.get("eventId") or leg.get("event_id"), leg.get("selection"))
        odds = leg.get("odds")
        if key[0] and key[1] and odds is not None:
            out[key] = float(odds)
    return out


def selection_odds(candidate):
    try:
        return float(candidate.get("odds"))
    except (TypeError, ValueError):
        return None


def drift_against(candidate, previous_odds):
    current = selection_odds(candidate)
    previous = previous_odds.get((candidate.get("event_id"), candidate.get("selection")))
    if current is None or previous is None:
        baseline = candidate.get("baseline_odds")
        previous = float(baseline) if baseline not in (None, "") else None
    if current is None or previous is None:
        return None
    return round(current - previous, 2)


def cup_totals_mismatch(candidate, match_ctx):
    if not (candidate.get("cup") or (match_ctx or {}).get("cup")):
        return False
    if candidate.get("selection") != "U2.5":
        return False
    o25 = (match_ctx or {}).get("O2.5")
    fair = (match_ctx or {}).get("fair_O2.5")
    try:
        if o25 is not None and float(o25) <= 1.85:
            return True
        if fair is not None and float(fair) >= 0.52:
            return True
    except (TypeError, ValueError):
        return False
    return "NEEDS_CUP_PROFILE_CHECK" in (candidate.get("tags") or [])


def fetch_news_snippets(home, away, timeout=NEWS_TIMEOUT):
    query = f"{home} {away} lineup injury rotation"
    url = "https://site.web.api.espn.com/apis/search/v2?query=" + query.replace(" ", "%20")
    try:
        data = get_json(url, tries=1, timeout=timeout, headers={"Origin": "https://www.espn.com", "Referer": "https://www.espn.com/"})
    except Exception:
        return []
    snippets = []
    for item in _walk_strings(data):
        if item and len(item) > 24:
            snippets.append(item)
        if len(snippets) >= 12:
            break
    return snippets


def _walk_strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from _walk_strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk_strings(value)


def news_flags(snippets, selection):
    text = " ".join(snippets)
    flags = []
    if ROTATION_RE.search(text):
        flags.append({
            "flag": "YOUTH_OR_HEAVY_ROTATION",
            "selections": [selection] if selection else None,
            "note": "Automated news/lineup check found rotation or youth keywords.",
        })
    if MOTIVATION_RE.search(text):
        flags.append({
            "flag": "LOW_MOTIVATION_CUP",
            "selections": [selection] if selection else None,
            "note": "Automated news check found low-motivation cup language.",
        })
    if INJURY_RE.search(text):
        flags.append({
            "flag": "KEY_INJURY_CRISIS",
            "selections": [selection] if selection else None,
            "note": "Automated news check found centre-back / defensive-unit injury language.",
        })
    return flags


def build_auto_dossier(stage1, previous_feed_path=None, news_lookup=None):
    previous = load_previous_odds(previous_feed_path)
    matches_ctx = stage1.get("matches") or {}
    by_event = {}
    for candidate in stage1.get("candidates") or []:
        by_event.setdefault(candidate["event_id"], []).append(candidate)

    entries = []
    seen = set()
    for event_id, group in by_event.items():
        seen.add(event_id)
        sample = group[0]
        ctx = matches_ctx.get(event_id) or sample.get("match_markets") or {}
        snippets = []
        if news_lookup:
            snippets = news_lookup(sample.get("home") or "", sample.get("away") or "", sample.get("match") or "")
        flags = []
        boosters = []
        notes = ["Automated Stage 2: live odds, cup profile, and optional public news checks."]
        cup = bool(sample.get("cup") or ctx.get("cup") or is_cup(sample.get("league") or "", ""))
        for candidate in group:
            drift = drift_against(candidate, previous)
            if drift is not None and drift >= T["reverse_steam_drift"]:
                flags.append({
                    "flag": "UNEXPLAINED_REVERSE_STEAM",
                    "selections": [candidate["selection"]],
                    "note": f"Selection drifted out {candidate.get('baseline_odds') or previous.get((event_id, candidate['selection']))} -> {candidate.get('odds')} (+{drift}).",
                })
            elif drift is not None and drift <= -0.08:
                boosters.append({
                    "flag": "SHARP_STEAM_CONFIRMATION",
                    "selections": [candidate["selection"]],
                    "note": f"Odds shortened {drift:+.2f} toward the BetEX selection.",
                })
            if cup_totals_mismatch(candidate, ctx):
                flags.append({
                    "flag": "CUP_TOTALS_MISMATCH",
                    "selections": ["U2.5"],
                    "note": "Cup totals market/profile contradicts an Under 2.5 built on league splits.",
                })
            flags.extend(news_flags(snippets, candidate.get("selection")))
        notes_extra = []
        if OPPONENT_INJURY_RE.search(" ".join(snippets)):
            notes_extra.append(
                "Opponent injury headlines noted but not used as a booster (v1.2)."
            )
        entries.append({
            "event_id": event_id,
            "match": sample.get("match"),
            "checked": True,
            "cup_profile_checked": True,
            "is_cup": cup,
            "flags": _dedupe_flags(flags),
            "boosters": _dedupe_flags(boosters),
            "notes": " ".join(notes + notes_extra),
        })

    for event_id, ctx in matches_ctx.items():
        if event_id in seen:
            continue
        if not ctx.get("cup"):
            continue
        snippets = news_lookup(ctx.get("home") or "", ctx.get("away") or "", ctx.get("match") or "") if news_lookup else []
        flags = news_flags(snippets, None)
        if not any(flag.get("flag") in CUP_ROTATION_FLAGS for flag in flags):
            continue
        entries.append({
            "event_id": event_id,
            "match": ctx.get("match"),
            "checked": True,
            "cup_profile_checked": True,
            "is_cup": True,
            "flags": _dedupe_flags(flags),
            "boosters": [],
            "notes": "Automated Stage 2 cup scan with no Stage 1 candidate on this fixture.",
        })

    return {
        "date_gmt": datetime.now(timezone.utc).date().isoformat(),
        "source": "automated_stage2_hourly",
        "matches": entries,
    }


def run_stage2(stage1, previous_feed_path=None, news_lookup=None):
    previous_feed = load_previous_feed(previous_feed_path)
    dossier = build_auto_dossier(stage1, previous_feed_path=previous_feed_path, news_lookup=news_lookup)
    legs = apply_veto_gate(stage1.get("candidates") or [], dossier)
    legs, pivots = cup_rotation_pivot(legs, dossier, stage1.get("matches"))
    legs = apply_previous_run_guards(legs, previous_feed)
    return legs, pivots, dossier


def _dedupe_flags(rows):
    seen = set()
    out = []
    for row in rows:
        key = (row.get("flag"), tuple(row.get("selections") or []), row.get("note"))
        if key in seen:
            continue
        seen.add(key)
        cleaned = dict(row)
        if not cleaned.get("selections"):
            cleaned.pop("selections", None)
        out.append(cleaned)
    return out
