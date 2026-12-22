#!/usr/bin/env python3
"""SportyBet GH catalogue + Sportradar public stats fetcher used by Pricing Edge v1.1.

Self-contained for BetAgree: no dc_engine_v3 import and no hardcoded workspace paths.
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from http_client import get_json  # noqa: E402

GHANA = timezone.utc  # Africa/Accra == UTC
DAY = datetime.now(GHANA).date().isoformat()

LEAGUE_MAP = {
    "Indonesia|Super League": "Indonesia Super League",
    "Vietnam|V-League 1": "Vietnam V.League 1",
    "Thailand|Thai League 1": "Thailand League 1",
    "India|Indian Super League": "India ISL",
    "Egypt|Premier League": "Egypt Premier",
    "Azerbaijan|Premier League": "Azerbaijan Premier League",
    "Portugal|Liga Portugal": "Portugal Liga",
    "Portugal|Liga Portugal 2": "Portugal Liga 2",
}


def fetch_catalogue():
    events = []
    for page in range(1, 21):
        url = (
            "https://www.sportybet.com/api/gh/factsCenter/pcUpcomingEvents?sportId=sr%3Asport%3A1"
            "&marketId=1%2C10%2C11%2C18%2C19%2C20%2C29%2C31%2C32%2C60%2C68%2C90"
            f"&pageSize=100&pageNum={page}"
        )
        data = get_json(url)
        tournaments = [t for t in (data.get("data") or {}).get("tournaments") or []]
        count = 0
        for tournament in tournaments:
            for event in tournament.get("events") or []:
                events.append((tournament, event))
                count += 1
        if count == 0:
            break
    return events


def uid(team_id):
    return str(team_id).split(":")[-1]


_lastx = {}


def lastx(team_uid):
    if team_uid not in _lastx:
        data = get_json(
            f"https://stats.fn.sportradar.com/common/en/Europe:Berlin/gismo/stats_team_lastx/{team_uid}/30"
        )
        doc = (data.get("doc") or [{}])[0]
        matches = ((doc.get("data") or {}).get("matches")) if doc.get("event") != "exception" else None
        _lastx[team_uid] = matches or []
    return _lastx[team_uid]


def completed_rows(matches, team_uid, before_uts):
    """Return list of (uts, team_is_home, gf, ga, opp_uid) most recent first."""
    out = []
    for match in matches:
        if match.get("canceled") or match.get("postponed") or match.get("walkover"):
            continue
        uts = (match.get("time") or {}).get("uts") or 0
        if not uts or uts >= before_uts:
            continue
        home = match["teams"]["home"]
        away = match["teams"]["away"]
        if home.get("virtual") or away.get("virtual"):
            continue
        ft = (match.get("periods") or {}).get("ft") or match.get("result") or {}
        try:
            fh = int(ft["home"])
            fa = int(ft["away"])
        except Exception:
            continue
        hu = str(home.get("uid", home.get("_id")))
        au = str(away.get("uid", away.get("_id")))
        if hu == str(team_uid):
            out.append((uts, True, fh, fa, au))
        elif au == str(team_uid):
            out.append((uts, False, fa, fh, hu))
    out.sort(key=lambda row: -row[0])
    return out


def versus(a, b):
    data = get_json(f"https://stats.fn.sportradar.com/common/en/Europe:Berlin/gismo/stats_team_versus/{a}/{b}")
    doc = (data.get("doc") or [{}])[0]
    if doc.get("event") == "exception":
        return []
    return (doc.get("data") or {}).get("matches") or []


def market_prices(event):
    prices = {}
    outcomes = {}

    def put(key, market, outcome):
        if outcome.get("isActive", 1) != 1 or market.get("status", 0) != 0:
            return
        try:
            prices[key] = float(outcome["odds"])
        except Exception:
            return
        outcomes[key] = {
            "marketId": market["id"],
            "specifier": market.get("specifier") or None,
            "outcomeId": outcome["id"],
            "odds": float(outcome["odds"]),
        }

    for market in event.get("markets") or []:
        mid = market["id"]
        spec = market.get("specifier") or ""
        for outcome in market.get("outcomes") or []:
            oid = outcome["id"]
            if mid == "1":
                put({"1": "HOME_WIN", "2": "DRAW", "3": "AWAY_WIN"}[oid], market, outcome)
            elif mid == "11":
                put({"1": "HOME_DNB", "2": "AWAY_DNB"}.get(oid, "DNB_" + oid), market, outcome)
            elif mid == "29":
                put({"74": "GG", "76": "NO_GG"}.get(oid, "GG_" + oid), market, outcome)
            elif mid == "18" and spec.startswith("total="):
                line = spec.split("=")[1]
                if line in ("1.5", "2.5", "3.5"):
                    put(("OVER_" if oid == "12" else "UNDER_") + line, market, outcome)
            elif mid == "19" and spec == "total=0.5" and oid == "12":
                put("HOME_OVER_0.5", market, outcome)
            elif mid == "20" and spec == "total=0.5" and oid == "12":
                put("AWAY_OVER_0.5", market, outcome)
    prices.pop("DNB_3", None)
    return prices, outcomes


def dc_prices(event):
    for market in event.get("markets") or []:
        if market["id"] == "10":
            prices = {}
            for outcome in market.get("outcomes") or []:
                key = {"9": "1X", "10": "12", "11": "X2"}.get(outcome["id"])
                if key:
                    prices[key] = float(outcome["odds"])
            return prices
    return {}


def main():
    events = fetch_catalogue()
    print("catalogue", len(events), "day", DAY)


if __name__ == "__main__":
    main()
