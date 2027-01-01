#!/usr/bin/env python3
"""Fetch a URL with Chrome TLS impersonation and print the body."""

from __future__ import annotations

import json
import os
import sys


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: fetch_page.py URL", file=sys.stderr)
        return 2
    url = sys.argv[1]
    method = (sys.argv[2] if len(sys.argv) > 2 else "GET").upper()
    try:
        extra_headers = json.loads(os.environ.get("BETMINES_FETCH_HEADERS") or "{}")
    except json.JSONDecodeError:
        extra_headers = {}
    payload = sys.stdin.read() if method != "GET" else None
    try:
        from curl_cffi import requests
    except ImportError:
        print("curl_cffi is not installed", file=sys.stderr)
        return 3

    last_error = "fetch failed"
    for impersonate in ("chrome", "chrome131", "chrome124"):
        try:
            headers = {
                "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9",
                **{key: value for key, value in extra_headers.items() if value},
            }
            request = requests.post if method == "POST" else requests.get
            response = request(
                url,
                impersonate=impersonate,
                timeout=25,
                headers=headers,
                data=payload if method == "POST" else None,
            )
            body = response.text or ""
            if response.status_code == 200 and "Just a moment" not in body[:500] and "sgcaptcha" not in body[:400]:
                sys.stdout.write(body)
                return 0
            last_error = f"HTTP {response.status_code} via {impersonate}"
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)
    print(last_error, file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
