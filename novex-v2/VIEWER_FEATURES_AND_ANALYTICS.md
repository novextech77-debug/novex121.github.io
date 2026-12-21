# Novex Stream 2.0 — Viewer features and content performance requirements

These requirements are part of the 2.0 development scope. Production `main` remains untouched.

## Viewer experience

### Free downloads for movies, series and anime
- The viewer UI exposes movie download actions and episode download actions for series/anime.
- Episodic downloads require a selected episode belonging to the selected title.
- The media API checks published status, active verified download rights for the viewer's territory, ready primary media, signed URL enforcement and legacy Premium entitlement.
- Signed download URLs expire after 30 minutes; never expose a permanent raw Stream URL or API credential.
- The browser download history is device-local and records requests, not verified completed downloads. It is not DRM-protected offline playback or a cloud-synced library.
- End-to-end download verification remains blocked until a published movie and at least one licensed, ready episode are available.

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
- Low-rated titles are presented for human review. The Admin content library now has a deliberate, reversible Unpublish action for published titles; it moves a title to the explicit unpublished state while preserving media, rights records, ratings and viewer history.
- The media Worker now implements signed MP4 preparation for movies and individual series/anime episodes. This code path still needs authenticated end-to-end validation with eligible content.
- Added a private `playback_sessions` table with RLS enabled and no `anon` or `authenticated` grants; only the server `service_role` can access it.
- Deployed `novex-stream-analytics-api` from `novex-v2/api/analytics-worker.js`, with owner-only server-timed heartbeats and a role-checked aggregate analytics endpoint. Playback sessions are created server-side by the media Worker after authorization. Its `SUPABASE_SECRET_KEY` secret is configured.
- Deployed a signed playback-token endpoint on `novex-stream-media-api`. It verifies published status, Zambian streaming rights, premium entitlements, episode ownership, ready media, and Cloudflare Stream signed-URL enforcement before returning a four-hour token restricted to Zambia.
- Connected the viewer dashboard to the secure playback endpoint and added a responsive HLS player with adaptive quality and episode selection for series/anime.
- Added a private rights-check RPC and viewer RLS policy that exposes only ready primary assets for published titles. The SECURITY DEFINER rights lookup is kept in the non-exposed `private` schema; its public wrapper is SECURITY INVOKER. Supabase security advisors now report no issue for this function; the remaining password-leak protection warning is a Free-plan limitation.
- Added an admin Viewer analytics page for 24-hour, 7-day, 30-day and all-time windows, including title/episode breakdowns.
- The Cloudflare Stream API token and analytics `SUPABASE_SECRET_KEY` are both configured as Cloudflare Worker secrets (values remain private). A real upload and playback still need end-to-end testing with an authorized Studio account, an active verified Zambia licence, and a fully processed video. The current database has zero published titles, active ZM streaming licences, ready primary assets, and active subscription plans, so there is no eligible media to test yet. The viewer player is connected to secure playback and heartbeat reporting. The analytics Worker rejects direct viewer session creation; the media Worker creates the session server-side after playback authorization. The required `SUPABASE_SECRET_KEY` secret binding is now present on both `novex-stream-media-api` and `novex-stream-analytics-api`. Continue monitoring validated heartbeat/session writes and compare aggregate counts with real viewing activity before treating analytics as fully production-verified.

## Acceptance criteria

1. A viewer can rate a movie 1–5 stars, reload, and see their own saved rating.
2. A viewer cannot edit another viewer's rating or submit multiple ratings for the same title.
3. A public catalogue response exposes average rating and rating count, but no viewer-count metric.
4. Admin/authorized content managers can see high- and low-rated movie lists with sample sizes.
5. Removing a low-rated movie requires a deliberate confirmation and uses reversible unpublishing/archive semantics.
6. Admin/authorized content managers can see private play counts for movies, series, anime, and episode breakdowns.
7. A normal viewer cannot access analytics routes, views, or raw event records.
8. Only published movies or selected published episodes with appropriate rights and entitlements can be downloaded; no public permanent media URL is exposed.


## Premium rollout status

- Premium payments and checkout are paused until Novex approves a secure payment gateway suitable for Zambia and future markets.
- The Admin Dashboard no longer exposes Premium access selection or Limited-Time Free promotion scheduling.
- New titles are always created with `is_premium=false` while Premium is paused.
- Existing server-side entitlement checks remain fail-closed for any legacy title that is already marked Premium. Do not remove or bypass those checks as a shortcut; review any legacy Premium-marked content before reopening the feature.
- No payment gateway, checkout, recurring billing, or paid entitlement activation should be introduced until a separate security and provider review is completed.


## Free downloads for movies, series and anime

The viewer can request MP4 downloads for published movies and for individual published series/anime episodes. Download access is independent of a Premium subscription for Free titles, but the media API still requires an active verified licence with explicit download permission for the viewer's territory, a ready primary video asset, and a valid signed download URL. Each download URL expires after 30 minutes. Premium-marked legacy content retains its entitlement check while Premium rollout is paused.

The viewer library records download requests on the current device; it is not a cloud-backed offline library or DRM-protected offline playback. Browser downloads are saved through the browser's normal download handling.

## Licence email reminders

The admin dashboard continues to show verified rights expiring within seven days. The intended email recipient is Novextech77@gmail.com. Automated email delivery is not active yet because the Cloudflare account currently has no onboarded custom sending domain. Once a sender domain is available and verified, configure Cloudflare Email Sending and the scheduled reminder worker before treating email delivery as enabled.


## PWA, search and Android release readiness

- The development branch now includes a web app manifest, SVG app mark, service worker, public welcome page, robots.txt and sitemap.xml.
- The service worker caches only the public/app shell and same-origin static assets; it does not cache authenticated API responses, playback URLs or video streams.
- The original Novex red logo intro animation has been restored on the 2.0 welcome and viewer entry points, with reduced-motion support.
- The viewer dashboard is authentication-gated and marked noindex. Search engines should index the public welcome page, not private account or admin pages.
- The current sitemap/canonical URLs use the Pages preview domain and must be updated after the custom domain is selected and attached.
- The PWA install prompt is browser-dependent; verify installability on Android Chrome after the current deployment succeeds.
- No Android APK/AAB has been built or signed yet. A Trusted Web Activity or native wrapper requires a final HTTPS domain, package ID, signing key, Digital Asset Links file and device QA. Google Play submissions should use an Android App Bundle (AAB), not a standalone APK.
- Google Search Console ownership verification and sitemap submission remain manual release tasks after the custom domain is live.


## Uploaded artwork and featured-title hero

- Admins can upload portrait posters and landscape backdrops for existing titles from the Content Library artwork panel.
- Accepted formats: JPEG, PNG, WebP and AVIF; maximum 8 MB per image. SVG is rejected. The media Worker validates the image signature and stores the original in the existing private R2 bucket.
- Artwork is attached to the title record and delivered publicly only while the title is published. Draft/unpublished title images are not served by the public artwork route.
- Viewer cards prefer uploaded posters, then TMDB poster artwork, then a title-initial fallback. The home hero prefers uploaded backdrops, then TMDB backdrop/poster, then a branded gradient fallback; no blank hero panel is shown while artwork is loading.
- The home hero rotates every 30 seconds among up to eight published titles, ranked using aggregate validated playback-session starts (55%) and average viewer rating (45%), with featured/newer tie-breakers. It includes title, type, year, rating/views where available, and a Watch action.
- Public hero metrics are exposed through a narrowly scoped database function that returns only per-title aggregate counts and averages, never viewer IDs or individual viewing records.
- Real upload and browser image-rendering tests remain to be completed using an admin account and published test title.
