# Clan Tracker

Tracks Clash of Clans member performance for any clan:

- **Clan Wars / CWL / All Wars**: stars, average stars, three-stars, average destruction, attacks used, attacks missed.
- **Clan Capital**: capital gold looted, attacks used, attacks missed. Each weekend has 5 base attacks. A 6th attack only counts toward "missed" if the member unlocked it by destroying a district.

Two views:

- **Lifetime**: everything recorded since the clan was added.
- **Monthly**: resets each time CWL ends. A period runs from the end of one CWL to the end of the next, and includes the CWL that closes it. Earlier periods stay selectable.

## How it works

The Clash of Clans API only shows per-member attacks for the *current* war. A background poller in the Next.js server checks every tracked clan every 10 minutes, plus right after a war ends. It saves each war and raid weekend to SQLite, and history builds from the day a clan is added.

- Regular wars: `/clans/{tag}/currentwar`. The clan's war log must be public.
- CWL: `/clans/{tag}/currentwar/leaguegroup` plus each round's war.
- Raid weekends: `/clans/{tag}/capitalraidseasons`. When a clan is added, the last ~10 weekends are backfilled. For those weekends only members who raided are known, so people who skipped them entirely aren't counted as missed.
- Only finished wars and weekends count in the tables. In-progress ones are shown as a banner.

Code: `lib/tracker.ts` (polling and saving), `lib/stats.ts` (periods and aggregates), `lib/db.ts` (schema), `app/clan/[tag]/page.tsx` (UI).

## Setup

Requires Node.js 22.13+ (uses the built-in `node:sqlite`).

1. Create an API key at https://developer.clashofclans.com. Keys only work from the IPs you list:
   - On a server, use the server's public IP.
   - Locally, use your home IP (search "what is my ip"). It may change.
   - Alternatively, use the RoyaleAPI proxy: create the key for IP `45.79.218.79` and set `COC_API_BASE` (see `.env.example`).
2. `cp .env.example .env.local` and set `COC_API_TOKEN`.
3. `npm install`
4. `npm run dev` and open http://localhost:3000.

## Hosting

The app must run as a long-lived Node server, because the poller lives inside it. Serverless platforms like Vercel won't work: the poller stops between requests, and the IP isn't fixed.

On a small VPS (any provider):

```sh
npm ci
npm run build
COC_API_TOKEN=... npm start        # or run under pm2 / systemd
```

Back up `data/clan-tracker.db`. It holds all history.

## License

All rights reserved. See [LICENSE](LICENSE). Viewing the code is fine; copying or reusing it is not allowed without permission.
