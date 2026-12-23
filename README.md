# BloxRank — API-only update

Unofficial Roblox fan project. React/Vite, Vercel serverless functions. **No database, cron service, API keys, environment variables, accounts, or user-side historical collection required. Optional personal preferences use local browser storage.**

## Deploy to your existing GitHub / Vercel project

1. Extract the ZIP, open the folder, and upload its contents (not the enclosing folder) to the root of the existing repository. Commit the changes on the branch Vercel deploys.
2. Vercel should deploy automatically using the existing integration. Framework: Vite; build command: `npm run build`; output: `dist`. The included `vercel.json` sets a function timeout, not a scheduler.
3. Open the site and try Overview, Trending, Games > Surprise Me, and an individual game page. Check `/api/games`, `/api/trends?range=24h`, `/api/catalog?random=1`, and `/api/past?id=994732206&range=24h` on your own domain. Historical outages are clearly indicated. A successful fallback trend response has `historyUnavailable: true`, not measured growth.
4. If you previously deployed the database version (not required), remove obsolete `api/collect.js`, `api/history.js`, `lib/store.js` and its cron configuration. This package overwrites the original local storage modules with inert files so no old code is used. No secrets should be committed.

## Sources and coverage

- Official Roblox chart and game APIs: live leaderboard, metadata, votes and thumbnails. Checks up to 150 chart candidates; not a complete worldwide leaderboard. Existing 120-second server cache; warm-instance stale fallback, not guaranteed after cold starts.
- DevStack (https://devstack.works/api-docs): publicly documented keyless history and trend API. Historical points are provider observations, not visitor snapshots. Overview/Trending use the provider's top-playing chart, then batched details for 1h/24h/7d. Seven-day change means today's average compared with the same day last week. Approximate absolute gains/losses derive from rounded provider percentages; weekly absolute values and historical rank movement/new entries are not inferred. If it fails, the official Roblox Top Trending chart is shown as a chart, not as historical growth. Game and comparison history support provider 24h/7d/30d ranges. The site does not promise data availability for every game. DevStack fair use asks for caching and roughly one request per second; requests are cached, serialized within a warm instance, with cooldown on HTTP 429. CDN caching reduces repeat invocations but cannot guarantee cross-instance quota enforcement without a shared coordination service.
- Rolimon's (https://www.rolimons.com/games): tracked game list, keyless catalog endpoint `https://api.rolimons.com/games/v1/gamelist`, documented format in Roblox developer community. Catalog-wide search and player/name sorting, random sampling on the server, repeat avoidance. Catalog values are provider counts, not guaranteed real-time. The catalog is curated; random does not mean every Roblox experience. Fallback is up to 250 Roblox chart candidates. Detailed stats resolve place IDs to universe IDs through Roblox; Play links use root place IDs. Global catalog sorts by visits/favorites/ratings cannot be supported by the Rolimon's list; the live leaderboard retains visits and rating sorts. Individual game stats still show visits, favorites, ratings when supplied. The former unverified revenue estimates have been removed.
- Watchlists are stored locally in the browser; comparison choices are temporary and may be shared by URL. No background notifications are provided. No historical rank arrows or invented history.

## Development

Node 22 recommended. `npm ci`, `npm run dev`, `npm test`, `npm run build`. Vite development server includes the same four server routes. Tests mock upstream responses; they do not prove live API availability. All JavaScript syntax and JSX transpilation checks passed in the editing environment. The full Vite production build and external API smoke tests could not run there because network/DNS and dependencies were unavailable. Verify the live deployment on Vercel before relying on the data.

## Player and community directory (new)
- `#players` and `#groups` provide name search, ID/profile URL lookup and shareable ID-based pages. Search pages and public created-experience lists support cursor pagination.
- `GET /api/directory?kind=player|group&mode=search|profile|games` uses only fixed public Roblox domains, bounded query strings and numeric IDs. Search accepts `q` and optional `cursor`; profile accepts `id`; games accepts `id` and optional `cursor`.
- Profile information, public connection counts, groups/roles, community membership totals, and public created experiences use Roblox Users, Friends, Groups, Games and Thumbnails APIs. Legacy public search and profile routes can change; no cookie or API key is used. Restricted or unavailable fields are shown as unavailable, never inferred. No live presence, private inventory, personal account information, or Robux balances are collected.
- Server-side short-lived caching and request coalescing use the existing provider utility. No database, cron job or environment variables are needed. Personal settings use localStorage when available. Directory calls are independent of game leaderboard and historical providers. The main leaderboard is not polled while the directory is open.
- API references: https://create.roblox.com/docs/cloud/reference/features/users ; https://create.roblox.com/docs/cloud/reference/domains/groups ; https://create.roblox.com/docs/cloud/reference/domains/games ; https://create.roblox.com/docs/cloud/reference/domains/thumbnails ; https://create.roblox.com/docs/cloud/reference/domains/friends . Public legacy search routes also documented at https://github.com/alexbnewhouse/PyRoblox/blob/main/docs/roblox-endpoints.md .
- Deploy through existing ZIP updater. Verify a player ID (e.g. 1), a group ID (e.g. 7), name search, public experience links and mobile layout after deployment. Mock tests exercise partial failures and input validation; upstream access and production deployment are not verified in the development sandbox.

### Expanded public details
Player, community and experience pages have on-demand detail sections with cursor pagination. Game search also accepts a place ID or Roblox game URL. Sections depend on Roblox public endpoint availability; authentication-required records are not bypassed. Existing Rolimon’s catalog and DevStack history remain in use. No new credentials are required. Some legacy endpoints may be retired or restricted.

### API compatibility update — December 2026

- Friends, followers, following and forums require Roblox authentication; the public dashboard links to Roblox instead of repeatedly requesting those lists. Community walls are retired. Public social counts remain independently requested.
- Avatar details use the public v4 avatar route. Outfits use `itemsPerPage` and `paginationToken`. Game passes use the replacement `apis.roblox.com` game-pass route and its page tokens (availability remains subject to Roblox access policy).
- Communities include announcements, name history, and a role selector for role-member lists. Legacy all-member and relationship lookups are best effort only.
- Restricted and missing data are distinct from retryable rate limits and network failures. No account cookies or external proxy are required or used. Successful empty lists are not replaced with fabricated data.
- Test coverage uses mocked providers, not live Roblox traffic.

## V2.0 — Analytics

The new Analytics tab offers a scored ranking of the existing live leaderboard pool, dedicated DevStack rising/new/breakout charts, and a hidden-gems filter. Game pages show historical sample coverage, observed change, relative variation, hourly/daily growth, and on-demand daily engagement summaries. Daily engagement uses the documented DevStack compare endpoint; unknown/missing responses remain unavailable. All new data is public, keyless, and cached. No database or authentication was added.

BloxRank Score v1 is a heuristic, not an official ranking or prediction. Popularity (40%) uses a fixed logarithmic scale, 24-hour momentum (25%) maps -100% to 0 and +100% to 100, approval (20%) is the Roblox like ratio, and lifetime favorite intensity (15%) reaches 100 at a 1% favorite/visit ratio. All four inputs are required. Scores use Roblox live counts and DevStack growth, retrieved at different times. The ranking covers only the overlap of the current leaderboard and available historical momentum. Historical consistency is shown separately rather than included in the score without comparable coverage. Session minutes are provider data, not verified Roblox internal retention. No future or missing observations are interpolated.

New routes: `/api/analytics?mode=list&list=rising&range=24h`, `mode=list&list=new`, `mode=list&list=breakout`, `mode=game&id=<universeId>`, `mode=engagement&id=<universeId>`. See https://devstack.works/api-docs. Mock tests cover the new routes and scoring; live provider shapes should be verified after deployment.

## V2.1 — Cozy workspace

Mobile quick navigation (Home, Ranks, Games, Analytics, More), grouped desktop sidebar and accessible native menu dialog. Overview is the default page; existing hash links remain supported. Overview prioritizes live player activity and movement, with source coverage in expandable details. Analytics and profile detail selections are compact native controls. No API, authentication or data-provider changes.

## V3.0 — Final workspace release

- Unified search uses the existing catalog/directory routes in parallel, with separate source failures. Name search returns up to eight results per source; full directories remain available. Numeric searches check a game place ID, player ID and group ID; Roblox URLs open the matching profile directly.
- Studio rankings use creator type + ID from Roblox game details, never display-name matching. Rankings and portfolios cover the current tracked games only. Missing stats are counted as missing, not zero; per-metric coverage is shown.
- Market snapshot shows player concentration, tracked genre distribution, provider-reported growth, and a clearly labeled smaller/highly-rated games heuristic. It is not a forecast.
- My Space uses browser storage for saved games, player/group profiles, recent profiles/searches, and appearance. Clearing browser data removes them; they are not synced.
- Five mobile navigation categories, section links, desktop universal search, cozy/dark/light theme options.
- CSV export for leaderboard snapshots and tracked creators, with spreadsheet formula protection.
- PWA manifest and icons, production-only service worker. Offline mode shows a reconnect screen, never stale live API values. Installation depends on browser support.
- No new credentials, database, or authentication. Existing public API restrictions still apply.

Run `npm ci`, `npm test`, and `npm run build` before deployment. The GitHub ZIP updater validates these automatically.

## V3.1 — Game Intelligence

- Game profiles and Analytics show 24-hour momentum labels (Breakout ≥ +50%, Rising ≥ +10%, Stable between −10% and +10%, Cooling down ≤ −10%, Falling ≤ −30%). Missing or invalid changes are unavailable; these are historical classifications.
- Game Health Score v1 is separate from the existing BloxRank Score. It uses 35% observed 24-hour momentum, 25% consistency (100 minus coefficient of variation in percent), 20% Roblox approval, and 20% lifetime favorite intensity (100 at 1% favorites/visits). Momentum and consistency require at least 75% of expected 15-minute buckets and endpoints within 30 minutes of both ends of the day. All components are required, capped to 0–100; the score is not a future prediction or a retention metric.
- Compare up to four universe IDs, including games outside the leaderboard. Add by leaderboard, catalog name search, Roblox place ID or URL. Compare absolute players and normalized growth (100 at each first observation at/after shared start, within one sample interval). Zero baselines or insufficient overlapping observations are excluded. Charts break across gaps; legend and keyboard/tap selection are available. Existing shareable hash URLs remain supported.
- Discovery Lab joins the current Roblox leaderboard, DevStack top-playing growth and rising charts by universe ID. Presets document their exact thresholds. Steady activity uses 1h/24h change, not a full consistency analysis; growing studios require two rising tracked games sharing verified creator type/ID, not studio-wide growth. Results depend on provider coverage, not all Roblox games.
- Confidence shows sample coverage and latest recorded observations, metadata/response timestamps and incomplete data. Response timestamps are assembly times and may reflect cached upstream data. No fabricated observations. Uses the existing APIs, bounded current chart pools and at most four on-demand history queries per comparison. No account, database, keys or cron required. No new dependencies.
- Deploy by uploading the complete V3.1 ZIP to the repository root using the existing case-sensitive `BloxRank-*.zip` workflow. Do not unzip manually when using this workflow. GitHub Actions validates and commits the managed replacement files.

## V3.1.5 — Mobile polish

- Mobile navigation has a compact section selector and a top-bar All pages menu. The drawer lays out links within each section in two columns, uses a fixed-in-drawer close header, and scrolls independently when necessary. All existing routes, desktop navigation, and quick navigation remain intact.
- Discovery Lab uses one category selector instead of a wrapping button grid, labeled responsive filter controls with short player-count options, inline result counts and a comparison shortcut. Filter criteria and data provenance are still available in a collapsed disclosure.
- Empty states distinguish unavailable data, filters with no results, and categories with no qualifying games. Users can reset filters, browse all games, retry sources, or view trending games for the Growing studios category. When available, single-game creator growth signals appear as separately labeled related suggestions, not as qualifying studio matches. No scoring rules, discovery thresholds, or provider endpoints were changed.
- Updated PWA shell cache for V3.1.5.
