# BloxRank
Live ranking of the busiest Roblox games. Unofficial fan project, not affiliated with Roblox Corporation.

## Structure
    api/games.js      serverless proxy, ranking, cache, retries
    src/App.jsx       dashboard
    src/logic.js      search, sort, rank movement
    src/style.css, src/main.jsx, index.html
    vite.config.js    also serves /api/games locally
    test.mjs          tests with mocked Roblox responses

## Run locally (Node 20+)
    npm install
    npm test
    npm run dev       # open http://localhost:5173

No environment variables, keys or cookies are needed.

## Deploy free on Vercel
1. Create a GitHub repository and upload the contents of this folder (without node_modules).
2. Sign in at vercel.com with GitHub, choose Add New > Project, and import it.
3. Keep the detected Vite preset and click Deploy.
4. Open `https://<your-site>/api/games` to check that live data arrives.

Hobby plan: free, personal non-commercial use only (no ads or sales). It includes 1,000,000 function calls and 4 CPU-hours a month; see https://vercel.com/docs/plans/hobby

## Data and limits
- Sources: apis.roblox.com explore-api (charts), games.roblox.com (details, votes), thumbnails.roblox.com.
- The charts API is not in Roblox's official API reference and can change without notice. Review Roblox's terms before publishing.
- Only games that appear on a chart are candidates.
- Data is cached about 60 seconds. The refresh button cannot bypass that cache.
- Roblox may rate limit shared hosting IPs. The last good data is then shown with a warning.

## Version 2.0
Pages: Overview, Leaderboard, Trending, game pages (`#game-<universeId>`), Compare (`#compare=id,id`).

History is stored in your own browser (IndexedDB), not shared between visitors. It is collected only while the site is open and visible. Snapshots are kept in full for 24 hours, then one per hour up to 30 days. A period shows "Collecting data" until a snapshot exists near its start. No new setup or Roblox requests are needed.

Not built yet: alerts, Discover, genre analytics, themes, CSV export, installable app.

## Phase 2
Discover (`#discover`), Stats (`#stats`), Watchlist with alerts (`#watchlist`). Watchlist, alerts and the last 50 notifications are stored in your browser. Alerts are checked only while the site is open; there are no notifications after it is closed. The build creates `sw.js`, used only to show notifications.

Still to come: themes, CSV export, installable app.
