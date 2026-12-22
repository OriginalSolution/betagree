"""Emit the betagree.pricing-edge.v1 snapshot consumed by BetAgree."""
from __future__ import annotations

from datetime import datetime, timezone


def split_match(match):
    text = str(match or "").replace(" vs ", " v ")
    parts = text.split(" v ")
    if len(parts) < 2:
        return text.strip(), ""
    return parts[0].strip(), " v ".join(parts[1:]).strip()


def clean_leg(leg):
    home, away = split_match(leg.get("match"))
    markets = leg.get("match_markets") or {}
    return {
        "eventId": leg.get("event_id"),
        "kickoffGmt": leg.get("kickoff_gmt"),
        "home": markets.get("home") or home,
        "away": markets.get("away") or away,
        "match": leg.get("match"),
        "league": leg.get("league") or markets.get("league") or "",
        "cup": bool(leg.get("cup") or markets.get("cup")),
        "selection": leg.get("selection"),
        "selectionLabel": leg.get("selection_label") or leg.get("selection"),
        "odds": leg.get("odds"),
        "fairImpliedProb": leg.get("fair_implied_prob"),
        "vig1x2Pct": leg.get("vig_1x2_pct") if leg.get("vig_1x2_pct") is not None else markets.get("vig_1x2_pct"),
        "rules": leg.get("rules") or [],
        "tags": leg.get("tags") or [],
        "details": leg.get("details") or [],
        "tier": None if leg.get("tier") in (None, "-") else leg.get("tier"),
        "status": leg.get("status") or "PENDING_TEAM_NEWS",
        "vetoReasons": leg.get("veto_reasons") or [],
        "boosters": leg.get("boosters") or [],
        "teamNewsNotes": leg.get("team_news_notes"),
        "sporty": leg.get("sporty"),
    }


def clean_pivot(pivot):
    inner = pivot.get("pivot") or {}
    home, away = split_match(pivot.get("match") or inner.get("match"))
    return {
        "eventId": pivot.get("event_id") or inner.get("event_id"),
        "match": pivot.get("match") or inner.get("match"),
        "home": home,
        "away": away,
        "kickoffGmt": pivot.get("kickoff_gmt") or inner.get("kickoff_gmt"),
        "triggerFlags": pivot.get("trigger_flags") or [],
        "vetoedOnMatch": pivot.get("vetoed_on_match") or [],
        "selection": inner.get("selection"),
        "selectionLabel": inner.get("selection_label") or inner.get("selection"),
        "odds": inner.get("odds"),
        "fairImpliedProb": inner.get("fair_implied_prob"),
        "vig1x2Pct": inner.get("vig_1x2_pct"),
        "tier": inner.get("tier"),
        "details": inner.get("details") or [],
        "note": pivot.get("note"),
        "status": inner.get("status") or "APPROVED",
    }


def emit_feed(legs, pivots, slip, *, date, source, share=None, stage="STAGE_2"):
    cleaned = [clean_leg(leg) for leg in legs]
    pending = any(leg["status"] == "PENDING_TEAM_NEWS" for leg in cleaned)
    approved = [leg for leg in cleaned if leg["status"] == "APPROVED"]
    share = share or {}
    code = share.get("shareCode")
    link = share.get("link") or (f"https://www.sportybet.com/gh/?shareCode={code}" if code else None)
    slip_legs = [clean_leg(leg) for leg in (slip or {}).get("legs") or approved]
    return {
        "schema": "betagree.pricing-edge.v1",
        "model": "pricing_edge_v1.1",
        "date": date,
        "publishedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "stage": stage,
        "status": "APPROVED" if approved else ("PENDING_TEAM_NEWS" if pending else "EMPTY"),
        "source": source,
        "shareCode": code,
        "link": link,
        "pendingTeamNews": pending,
        "slip": {
            "nLegs": (slip or {}).get("n_legs") or len(slip_legs),
            "totalOdds": (slip or {}).get("total_odds"),
            "legs": slip_legs,
        },
        "legs": cleaned,
        "pivots": [clean_pivot(pivot) for pivot in pivots or []],
    }


def valid_feed(data):
    return (
        isinstance(data, dict)
        and data.get("schema") == "betagree.pricing-edge.v1"
        and isinstance(data.get("legs"), list)
        and isinstance(data.get("slip"), dict)
    )
