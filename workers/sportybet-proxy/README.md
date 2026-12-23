# SportyBet GH booking proxy

Cloudflare Worker that forwards `POST /api/gh/orders/share` to `https://www.sportybet.com/api/gh/orders/share` with CORS headers for the BetAgree dashboard.

The worker enforces the 0-SRL rule: any payload containing `SRL` or `Simulated Reality` is rejected.

## Deploy

```bash
npx wrangler deploy
```

Then set the dashboard env var to the worker URL, with no trailing slash:

```bash
VITE_SPORTYBET_PROXY_URL=https://betagree-sportybet-proxy.<account>.workers.dev
```

The browser books through `https://p2u-relay-c0mn.onrender.com/sportybet/share` unless `VITE_SPORTYBET_PROXY_URL` is set. A worker base URL is still accepted and is called at `${VITE_SPORTYBET_PROXY_URL}/api/gh/orders/share`. If the relay is waking up or unreachable, BetAgree falls back to the closest real pre-booked SportyBet GH code and a copy/share slip summary. It never invents a booking code.
