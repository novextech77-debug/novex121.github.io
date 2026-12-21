# Novex Stream 2.0 — Viewer features and content performance requirements

These requirements are part of the 2.0 development scope. Production `main` remains untouched.

## Viewer experience

### Movie downloads
- Viewers can download movies only when the title's licence explicitly permits offline/download rights in the viewer's territory.
- Download eligibility also checks the viewer's plan/entitlement and the title's free/premium access rules.
- Downloads must use an authorized, time-limited delivery flow. Never expose a permanent raw Cloudflare Stream URL or API credential in the browser.
- Show download progress, pause/resume where supported, storage usage, and a My Downloads library.
- Clearly handle expiry, revoked rights, unavailable titles, and device storage limitations.
- Do not enable downloads for series or anime in this first scope unless that requirement is explicitly expanded later.

### Viewer ratings
- Signed-in viewers can rate a title from 1 to 5 stars.
- One current rating per viewer per title; the viewer can edit or remove their own rating.
- Show average rating and number of ratings on viewer-facing title details/cards.
- Ratings are not the same as playback/view counts.
- Avoid letting a viewer submit ratings for a title that is not published or otherwise available to them.

## Admin / content management experience

### Ratings moderation and performance
- Separate dashboard queues: **Highest rated** and **Lowest rated** movies.
- Display average score, number of ratings, and rating distribution where useful.
- Make the minimum-rating-count threshold configurable; do not rank a title from one rating as if it were representative.
- Low-rated titles are candidates for human review, not automatic deletion.
- Provide a deliberate admin action to unpublish/archive/remove a title after checking licensing obligations, existing viewers' access, and content records. Prefer reversible unpublishing/archiving over destructive database deletion.
- Keep ratings and audit history when a title is archived where legally and operationally appropriate.

### Private viewer counts
- Show playback/viewer counts only in the admin and authorized content-management dashboards.
- Never return viewer counts in public catalogue endpoints or viewer-facing pages.
- Support movies, series, and anime. For series/anime, provide title-level totals and episode-level breakdowns.
- Distinguish total play starts, unique signed-in viewers, completed views, and watch time; define counting rules to avoid double-counting refreshes and retries.
- Count views from validated playback sessions on the server. Do not trust a client-side counter or a public insertable events table.
- Apply role checks on the server and database. Only admins and explicitly authorized content managers can read analytics.
- Record the time window (today, 7 days, 30 days, all time) and avoid exposing individual viewer identities in aggregate analytics by default.

## Current implementation status

- Database table `public.title_ratings` created with RLS.
- A signed-in viewer can create one 1–5 rating per title and update/delete only their own rating.
- Public read access is limited to rating rows; no anonymous write access.
- `public.title_rating_summary` aggregates average rating and rating count for display.
- Viewer dashboard now shows a 1–5 star rating control on movie cards, saves one rating per signed-in viewer, and displays the average/count summary.
- Admin dashboard now has separate highest- and lowest-rated movie queues with a configurable minimum rating-count threshold.
- Low-rated titles are presented for human review; reversible unpublishing is not yet wired into the queue.
- Movie download pipeline is not yet implemented.
- Added a private `playback_sessions` table with RLS enabled and no `anon` or `authenticated` grants; only the server `service_role` can access it.
- Deployed `novex-stream-analytics-api` from `novex-v2/api/analytics-worker.js`, with authenticated session creation, owner-only server-timed heartbeats, and a role-checked aggregate analytics endpoint.
- Added an admin Viewer analytics page for 24-hour, 7-day, 30-day and all-time windows, including title/episode breakdowns.
- The Cloudflare Stream API token is now present as a secret binding on the media Worker (verified by secret name/type only; its value remains private). A real upload still needs end-to-end testing with an authorized Studio account and an active verified Zambia licence. The analytics Worker is deployed, but its server-only `SUPABASE_SECRET_KEY` secret and viewer-player heartbeat integration are still pending; counts are not yet live or production-authoritative.

## Acceptance criteria

1. A viewer can rate a movie 1–5 stars, reload, and see their own saved rating.
2. A viewer cannot edit another viewer's rating or submit multiple ratings for the same title.
3. A public catalogue response exposes average rating and rating count, but no viewer-count metric.
4. Admin/authorized content managers can see high- and low-rated movie lists with sample sizes.
5. Removing a low-rated movie requires a deliberate confirmation and uses reversible unpublishing/archive semantics.
6. Admin/authorized content managers can see private play counts for movies, series, anime, and episode breakdowns.
7. A normal viewer cannot access analytics routes, views, or raw event records.
8. Only movies with appropriate rights and entitlements can be downloaded; no public permanent media URL is exposed.
