#!/usr/bin/env python3
"""Fetch FootyStats prediction boards with Chrome TLS impersonation."""

from __future__ import annotations

import json
import re
import sys
import time
from html import unescape
from typing import Any

BOARD = (
    "https://footystats.org/ajax_users.php"
    "?action=pdx&ptz=UTC&part=board&view=stats&show=lead&lg=0&off={off}"
)
DETAIL = "https://footystats.org/ajax_users.php?action=pdx&ptz=UTC&part=sx&id={id}&show=lead"
PAUSE_SECONDS = 4
IMPERSONATIONS = ("chrome", "chrome131", "chrome124", "chrome120")


def main() -> int:
    try:
        from curl_cffi import requests
    except ImportError:
        json.dump({"ok": False, "skipped": True, "error": "curl_cffi is not installed", "fixtures": []}, sys.stdout)
        return 0

    session = None
    last_error = "FootyStats request failed"
    for impersonate in IMPERSONATIONS:
        try:
            session = requests.Session(impersonate=impersonate)
            warmup = session.get("https://footystats.org/", timeout=25)
            if warmup.status_code == 403 or "Just a moment" in warmup.text[:400]:
                last_error = f"FootyStats Cloudflare challenge ({impersonate})"
                session = None
                continue
            break
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)
            session = None
    if session is None:
        json.dump({"ok": False, "skipped": True, "error": last_error, "fixtures": []}, sys.stdout)
        return 0

    fixtures: list[dict[str, Any]] = []
    offset = 0
    total = None
    pages = 0
    try:
        while pages < 20:
            if pages:
                time.sleep(PAUSE_SECONDS)
            response = session.get(
                BOARD.format(off=offset),
                timeout=25,
                headers={
                    "Referer": "https://footystats.org/",
                    "X-Requested-With": "XMLHttpRequest",
                    "Accept": "application/json, text/javascript, */*; q=0.01",
                },
            )
            if response.status_code != 200 or "Just a moment" in response.text[:400]:
                raise RuntimeError(f"FootyStats board HTTP {response.status_code}")
            payload = response.json()
            html = payload.get("html") or ""
            fixtures.extend(parse_board(html))
            total = payload.get("total", total)
            pages += 1
            nxt = payload.get("next")
            left = payload.get("left")
            if not html or left == 0 or nxt in (None, "", offset):
                break
            offset = int(nxt)
    except Exception as exc:  # noqa: BLE001
        json.dump({"ok": False, "skipped": True, "error": str(exc), "fixtures": fixtures}, sys.stdout)
        return 0

    # Enrich a small sample with per-match stats when the board row is thin.
    enriched = 0
    for fixture in fixtures:
        if enriched >= 12:
            break
        if fixture.get("markets") and fixture.get("kickoff"):
            continue
        match_id = fixture.get("id")
        if not match_id:
            continue
        time.sleep(PAUSE_SECONDS)
        try:
            detail = session.get(
                DETAIL.format(id=match_id),
                timeout=25,
                headers={"Referer": "https://footystats.org/", "X-Requested-With": "XMLHttpRequest"},
            )
            if detail.status_code == 200:
                apply_detail(fixture, detail.json() if detail.headers.get("content-type", "").startswith("application/json") else {"html": detail.text})
                enriched += 1
        except Exception:
            continue

    json.dump(
        {
            "ok": bool(fixtures),
            "skipped": not fixtures,
            "error": None if fixtures else "FootyStats returned no fixtures",
            "total": total,
            "fixtures": dedupe(fixtures),
        },
        sys.stdout,
    )
    return 0


def parse_board(html: str) -> list[dict[str, Any]]:
    rows = re.split(r"<tr[\s>]", html, flags=re.I)[1:] or re.split(r'class="[^"]*match[^"]*"', html, flags=re.I)[1:]
    fixtures = []
    for row in rows:
        parsed = parse_row(row)
        if parsed:
            fixtures.append(parsed)
    if fixtures:
        return fixtures
    # Fallback: pair consecutive team-like anchors.
    teams = [clean(text) for text in re.findall(r">([A-Z][^<]{2,40})<", html)]
    return []


def parse_row(row: str) -> dict[str, Any] | None:
    match_id = first(row, [r'data-id=["\'](\d+)', r"[?&]id=(\d+)", r"match[_-]?id['\"]?\s*[:=]\s*['\"]?(\d+)"])
    kickoff = parse_kickoff(row)
    teams = extract_teams(row)
    if len(teams) < 2:
        return None
    pick_text = clean(first(row, [r'data-pick=["\']([^"\']+)', r'class="[^"]*pick[^"]*"[^>]*>([^<]+)', r">((?:Home|Away|Draw|Over|Under|BTTS|Yes|No)[^<]{0,20})<"]) or "")
    season = number(first(row, [r"(\d+(?:\.\d+)?)\s*%"]))
    odds = number(first(row, [r'data-odds=["\']([\d.]+)', r">(\d+\.\d{2})<"]))
    value = number(first(row, [r'data-value=["\'](-?[\d.]+)', r"([+-]\d+(?:\.\d+)?)\s*%"]))
    league = clean(first(row, [r'data-league=["\']([^"\']+)', r'class="[^"]*league[^"]*"[^>]*>([^<]+)']) or "")
    markets = markets_from_pick(pick_text, season)
    return {
        "id": match_id,
        "home": teams[0],
        "away": teams[1],
        "kickoff": kickoff,
        "league": league or None,
        "pick": pick_text or None,
        "seasonPct": season / 100 if season and season > 1 else season,
        "odds": odds,
        "valueDiff": value,
        "markets": markets,
    }


def extract_teams(row: str) -> list[str]:
    named = re.findall(r'class="[^"]*(?:home|away|team)[^"]*"[^>]*>([^<]+)', row, flags=re.I)
    if len(named) >= 2:
        return [clean(named[0]), clean(named[1])]
    versus = re.search(r">([^<]{2,40})</a>\s*(?:vs?\.?|-)\s*<a[^>]*>([^<]{2,40})</a>", row, flags=re.I)
    if versus:
        return [clean(versus.group(1)), clean(versus.group(2))]
    text = clean(re.sub(r"<[^>]+>", " ", row))
    versus = re.search(r"([A-Za-z0-9 .'-]{3,40})\s+(?:vs?\.?|-)\s+([A-Za-z0-9 .'-]{3,40})", text)
    if versus:
        return [versus.group(1).strip(), versus.group(2).strip()]
    return []


def markets_from_pick(pick: str, season: float | None) -> dict[str, Any]:
    value = (pick or "").strip().lower()
    probability = None
    if season is not None:
        probability = season / 100 if season > 1 else season
    markets: dict[str, Any] = {}
    mapping = {
        "home": ("1x2", "home"),
        "1": ("1x2", "home"),
        "draw": ("1x2", "draw"),
        "x": ("1x2", "draw"),
        "away": ("1x2", "away"),
        "2": ("1x2", "away"),
        "over 2.5": ("ou25", "over"),
        "over": ("ou25", "over"),
        "under 2.5": ("ou25", "under"),
        "under": ("ou25", "under"),
        "btts yes": ("btts", "yes"),
        "yes": ("btts", "yes"),
        "btts no": ("btts", "no"),
        "no": ("btts", "no"),
    }
    for key, (market, side) in mapping.items():
        if value == key or value.startswith(key):
            markets[market] = {"pick": side, "probability": probability or 0.58}
            break
    return markets


def apply_detail(fixture: dict[str, Any], payload: Any) -> None:
    html = payload.get("html") if isinstance(payload, dict) else str(payload)
    if not html:
        return
    xg = re.findall(r"xG[^0-9]{0,12}(\d+(?:\.\d+)?)", html, flags=re.I)
    if len(xg) >= 2:
        fixture["xg"] = {"home": float(xg[0]), "away": float(xg[1])}
    if not fixture.get("markets"):
        pick = first(html, [r'class="[^"]*pick[^"]*"[^>]*>([^<]+)'])
        fixture["markets"] = markets_from_pick(pick or "", fixture.get("seasonPct"))


def parse_kickoff(row: str) -> str | None:
    unix = first(row, [r'data-time=["\'](\d{10})', r'data-ko=["\'](\d{10})'])
    if unix:
        return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(unix)))
    iso = first(row, [r'(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?)'])
    if iso:
        stamp = iso.replace(" ", "T")
        if len(stamp) == 16:
            stamp += ":00"
        return stamp + ("Z" if not stamp.endswith("Z") else "")
    return None


def first(text: str, patterns: list[str]) -> str | None:
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.I)
        if match:
            return match.group(1)
    return None


def number(value: str | None) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except ValueError:
        return None


def clean(value: str) -> str:
    return unescape(re.sub(r"\s+", " ", value or "")).strip()


def dedupe(fixtures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen = set()
    out = []
    for fixture in fixtures:
        key = fixture.get("id") or f"{fixture.get('home')}|{fixture.get('away')}|{fixture.get('kickoff')}"
        if key in seen:
            continue
        seen.add(key)
        out.append(fixture)
    return out


if __name__ == "__main__":
    raise SystemExit(main())
