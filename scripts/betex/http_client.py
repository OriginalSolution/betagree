"""HTTP helpers for the vendored BetEX engine. Prefer curl_cffi TLS impersonation."""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"
DEFAULT_HEADERS = {
    "Accept": "application/json,text/plain,*/*",
    "User-Agent": UA,
    "Origin": "https://www.sportybet.com",
    "Referer": "https://www.sportybet.com/gh/",
}


def get_json(url, tries=3, timeout=20, headers=None):
    last = None
    merged = {**DEFAULT_HEADERS, **(headers or {})}
    for i in range(tries):
        try:
            return _get_json_once(url, timeout, merged)
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(0.8 * (i + 1))
    raise last


def post_json(url, body, timeout=20, headers=None):
    merged = {
        **DEFAULT_HEADERS,
        "Content-Type": "application/json",
        **(headers or {}),
    }
    try:
        from curl_cffi import requests
        response = requests.post(url, json=body, impersonate="chrome", timeout=timeout, headers=merged)
        response.raise_for_status()
        return response.json()
    except ImportError:
        data = json.dumps(body).encode()
        req = urllib.request.Request(url, data=data, method="POST", headers=merged)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.load(resp)


def _get_json_once(url, timeout, headers):
    try:
        from curl_cffi import requests
        last_error = None
        for impersonate in ("chrome", "chrome131", "chrome124"):
            try:
                response = requests.get(url, impersonate=impersonate, timeout=timeout, headers=headers)
                if response.status_code == 200:
                    return response.json()
                last_error = RuntimeError(f"HTTP {response.status_code} via {impersonate}")
            except Exception as exc:  # noqa: BLE001
                last_error = exc
        if last_error:
            raise last_error
    except ImportError:
        pass
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp)
