# Deadline Rush

An endless Xmethod office challenge. The first three orders arrive one at a time. Every three deliveries unlock a harder level with shorter patience and more overlapping clients. The shift ends after three missed orders. Players can also finish early to see their stats.

Click or tap each client or station in the office. Every order goes to one desk and back to the same client. The card shows the current destination. Clients can leave while their order is in progress. Keyboard players can tab to the customer and station controls.

Handing off orders spends energy. Movement slows at two energy or less. Coffee restores all eight points while the queue clock runs. Development can doze off from level 2. Visit the desk to resume work, or bring a cup to shorten its remaining work time.

## Run locally

Use Node.js 24.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. The leaderboard is shared by browsers using that server. Both dev and preview persist ranks in `.data/leaderboard.sqlite`. Set `LEADERBOARD_DB` to choose another path. Playwright uses a separate in-memory database.

```sh
npm run build
npm run preview
npx playwright install chromium
npm test
```

## Publish to Cloudflare Pages

Use `npm run build` as the Pages build command and `dist` as the output directory. Set the build environment to Node.js 24. Create a D1 database, apply `migrations/0001_leaderboard.sql`, and bind it to the Pages project as `DB`. The repository’s `functions/api/leaderboard.ts` serves the API.

The weekly board rolls over on Mondays at 00:00 UTC. It ranks by level, then score, delivered orders, misses and time. The server replays the shift to calculate the result. The public response exposes rankings, while optional contact email stays in the database. Configure access and your retention policy before using it as a lead campaign.

## GitHub Pages demo

The GitHub Actions workflow publishes the frontend on main at https://tima-cpu.github.io/webgame1/. The demo includes gameplay, the manager profile and result sharing. The shared leaderboard requires the server-backed build described above.
