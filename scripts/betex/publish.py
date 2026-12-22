#!/usr/bin/env python3
"""Hourly BetEX Pricing Edge publisher for BetAgree GitHub Pages."""
from __future__ import annotations

import argparse
import json
import os
import sys
import traceback
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from pricing_edge_v1 import MODEL_VERSION, book_legs, build_slip, live_matches, stage1_scan  # noqa: E402
from schema import emit_feed, valid_feed  # noqa: E402
from stage2_auto import fetch_news_snippets, run_stage2  # noqa: E402

DEFAULT_OUT = os.path.join(REPO_ROOT, "public", "data", "pricing-edge.json")


def load_existing(path):
    try:
        with open(path) as handle:
            data = json.load(handle)
        return data if valid_feed(data) or isinstance(data, dict) else None
    except Exception:
        return None


def write_feed(path, feed):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as handle:
        json.dump(feed, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp, path)


def select_slip_legs(approved, limit=8):
    order = {"CORE": 0, "VALUE": 1, "BANKER": 2}
    ranked = sorted(
        approved,
        key=lambda leg: (
            order.get(leg.get("tier"), 9),
            -(leg.get("confluence_count") or 0),
            -(leg.get("edge_pct") or 0),
            leg.get("kickoff_gmt") or "",
        ),
    )
    chosen = []
    seen = set()
    for leg in ranked:
        if leg.get("event_id") in seen:
            continue
        seen.add(leg.get("event_id"))
        chosen.append(leg)
        if len(chosen) >= limit:
            break
    chosen.sort(key=lambda leg: leg.get("kickoff_gmt") or "")
    return chosen


def try_book(slip_legs):
    if not slip_legs:
        return {"shareCode": None, "link": None, "note": "no approved legs"}
    try:
        result = book_legs(slip_legs, dry_run=False)
        code = result.get("shareCode")
        return {
            "shareCode": code,
            "link": result.get("link") or (f"https://www.sportybet.com/gh/?shareCode={code}" if code else None),
            "note": "booked" if code else "booking returned no shareCode",
        }
    except BaseException as exc:  # booking must never fail the Pages deploy
        return {"shareCode": None, "link": None, "note": f"booking skipped: {exc}"}


def publish(out_path, *, book=True, news=True, keep_existing=True, after=None):
    today = datetime.now(timezone.utc).date().isoformat()
    matches, meta = live_matches(after)
    if not matches:
        existing = load_existing(out_path)
        if existing:
            print("Live scan found no upcoming fixtures; keeping previous snapshot")
            return existing
        raise RuntimeError("live scan returned no upcoming fixtures")
    stage1 = stage1_scan(matches)
    news_lookup = (lambda home, away, match: fetch_news_snippets(home or match, away or "")) if news else None
    legs, pivots, dossier = run_stage2(
        {"candidates": stage1["candidates"], "matches": stage1.get("matches") or {}},
        previous_feed_path=out_path,
        news_lookup=news_lookup,
    )
    approved = [leg for leg in legs if leg.get("status") == "APPROVED"]
    slip = build_slip(select_slip_legs(approved))
    share = try_book(slip.get("legs") or []) if book else {"shareCode": None, "link": None}
    feed = emit_feed(
        legs,
        pivots,
        slip,
        date=today,
        source=f"{MODEL_VERSION} hourly scan + {dossier.get('source')}",
        share=share,
        stage="STAGE_2",
    )
    feed["fixturesScanned"] = len(matches)
    feed["catalogueEvents"] = meta.get("catalogue_events")
    if not valid_feed(feed):
        raise RuntimeError("generated feed failed schema validation")
    write_feed(out_path, feed)
    return feed


def main(argv=None):
    parser = argparse.ArgumentParser(description="Publish live BetEX Pricing Edge JSON for BetAgree")
    parser.add_argument("--out", default=DEFAULT_OUT)
    parser.add_argument("--after", help="only kickoffs at/after HH:MM GMT")
    parser.add_argument("--no-book", action="store_true")
    parser.add_argument("--no-news", action="store_true")
    parser.add_argument("--keep-existing", action="store_true", default=True)
    parser.add_argument("--fail-hard", action="store_true", help="exit non-zero instead of keeping the previous snapshot")
    args = parser.parse_args(argv)
    try:
        feed = publish(
            args.out,
            book=not args.no_book,
            news=not args.no_news,
            keep_existing=args.keep_existing,
            after=args.after,
        )
        print(
            f"Published {feed['slip']['nLegs']} approved BetEX legs @ {feed['slip']['totalOdds']} "
            f"to {args.out} ({feed['status']})"
        )
        return 0
    except Exception as exc:
        print(f"BetEX live publish failed: {exc}", file=sys.stderr)
        traceback.print_exc()
        existing = load_existing(args.out)
        if args.keep_existing and existing:
            print(f"Keeping previous snapshot at {args.out}", file=sys.stderr)
            return 0 if not args.fail_hard else 1
        return 1


if __name__ == "__main__":
    sys.exit(main())
