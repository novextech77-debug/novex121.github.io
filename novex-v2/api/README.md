# Novex Stream 2.0 — Media API

The media API is a separate Cloudflare Worker so video ingestion can be deployed and secured independently of the existing viewer API.

- Worker: `novex-stream-media-api`
- URL: `https://novex-stream-media-api.novextech77.workers.dev`
- Source: `media-worker.js`
- Development branch: `novex-stream-2.0-development`
- R2 binding: `NOVEX_ASSETS` → `novex-assets` (EU jurisdiction)
- Supabase connection: publishable key and project URL for viewer-scoped checks; optional server-only `SUPABASE_SECRET_KEY` for creating private playback-session records. No service-role key is used.

## Upload workflow

1. Studio calls `POST /v1/admin/uploads` with a Supabase access token and a title ID.
2. The Worker verifies the Supabase session, admin/content-manager role, title visibility, and a currently valid verified streaming licence that includes Zambia (`ZM`).
3. The Worker creates a `video_assets` row and a `novex_upload_jobs` row using the user's JWT, so Supabase RLS remains in force.
4. Studio starts a TUS upload against the returned `upload_endpoint`.
5. The Worker validates the upload job and file length, then provisions a one-time TUS endpoint with Cloudflare Stream. The browser uploads directly to Stream; the Stream API token never reaches the browser.
6. Studio polls `GET /v1/admin/uploads/{jobId}` while Stream processes the video. When the asset becomes ready, the Worker checks for an English caption track and requests Cloudflare Stream AI caption generation if one does not exist. The caption state is returned to Studio while processing continues.

Current limits: 1 GB per video file (movie, series episode, or anime episode) and a maximum video duration reservation of 10,800 seconds (3 hours). The 1 GB limit is enforced in both the Studio interface and the media Worker before Cloudflare Stream provisions a TUS upload. TUS is used for resumable uploads, including files over 200 MB.

## Stream credential status

**Status: CONFIGURED** The Cloudflare account now lists the `CLOUDFLARE_STREAM_API_TOKEN` secret binding on `novex-stream-media-api`. Only its name and secret type are visible through configuration inspection; the credential value remains private.

The account ID, Supabase URL and publishable key are configured as non-secret Worker variables. The R2 bucket binding is present but is not yet used by the video-ingestion routes.

To verify the credential end to end, an authorized Studio account still needs a title with a verified, active Zambia streaming licence and a real upload test. The Cloudflare deployment and secret binding are confirmed; a successful external health request and real TUS upload have not yet been confirmed.

## API routes

- `GET /health` — non-sensitive service/configuration status (`stream_configured` and `analytics_configured`).
- `POST /v1/playback/token` — signed-in viewer playback authorization. Checks published status, current ZM streaming rights, premium entitlement where required, correct episode ownership, ready primary Stream asset, and signed-URL protection before issuing a four-hour geo-restricted token.
- `POST /v1/admin/uploads` — create a protected upload job.
- `POST /v1/admin/uploads/{jobId}/tus` — provision the one-time TUS upload URL.
- `GET /v1/admin/uploads/{jobId}` — refresh processing state.

## Important limitations

- Uploads are limited to content managers and admins; the test creator account is not automatically granted upload access.
- A title must have a verified, active streaming licence for Zambia before an upload can be provisioned.
- The admin website is served from the Novex Stream 2.0 Pages deployment at `/admin/`; the connected production branch is `novex-stream-2.0-development`.
- The viewer playback-token route is now deployed. It requires signed URLs, issues four-hour tokens, and restricts them to Zambia. The viewer dashboard player has been connected to this route with HLS adaptive playback, episode selection, and CC controls to enable/disable available subtitle tracks. Subtitles default to off. Actual playback and caption display still need a real licensed, fully processed video and an authenticated test account.
- English subtitles are requested automatically after each uploaded Stream video becomes ready. Cloudflare Stream stores the generated WebVTT captions and adds them to the HLS/DASH playback manifests. The Studio polls processing and caption status. The Stream API token must include the Stream Write permission needed by the captions generation endpoint; if it does not, video uploads still finish but the admin status reports the caption-generation error.
- End-to-end upload testing still requires a verified ZM licence, a permitted Studio account, and a successful real upload.

## Security note

Supabase RLS remains the database authorization layer. The media Worker checks the JWT through Supabase Auth and uses the user's JWT for viewer-scoped reads and upload database writes. Its optional private analytics-session insert uses a server-only Supabase secret API key; it does not use a service-role key. The project migration also revokes table-level privileges that bypass RLS from the existing public tables. Default-privilege changes could not be applied by the current database migration role, so future table migrations must include the same explicit privilege revocation.

## Private playback analytics Worker

A separate Worker is deployed from `analytics-worker.js` as:

- Worker name: `novex-stream-analytics-api`
- URL: `https://novex-stream-analytics-api.novextech77.workers.dev`
- Routes:
  - Direct `POST /v1/playback/sessions` is disabled (HTTP 410). Playback sessions are created server-side by the media Worker only after authorization and signed-token issuance.
  - `POST /v1/playback/sessions/{sessionId}/heartbeat` — owner-only heartbeat; elapsed watch time is capped using server time and duplicate sequence numbers are rejected.
  - `GET /v1/admin/analytics?window=24h|7d|30d|all` — role-checked aggregate analytics for admins and active content managers.
  - `GET /health` — service configuration status.

The database table `public.playback_sessions` is RLS-enabled and has no grants for `anon` or `authenticated`; only `service_role` can access it. The Worker validates viewer JWTs through Supabase Auth and uses a server-only Supabase secret API key to write/read analytics. The admin route re-checks the viewer's role and returns aggregates only; it does not return viewer identities.

### Analytics credential status

The analytics Worker is deployed with observability logs and traces enabled, and its `SUPABASE_SECRET_KEY` secret is configured. For secure session creation, add that same secret API key as a second Cloudflare Worker Secret named exactly `SUPABASE_SECRET_KEY` under **Workers & Pages → novex-stream-media-api → Settings → Variables and Secrets**. This second binding has now been configured on the media Worker. The next verification is a real playback test using a published title with an active, verified Zambia licence and a ready Stream asset. Never paste the key into ChatGPT, GitHub, browser code, or the admin page.

The analytics Worker uses the configured secret to read private aggregates and accept owner-only, server-timed heartbeats. The media Worker creates playback sessions using the same secret only after issuing an authorized signed token. The viewer player sends heartbeats when a session ID is returned. The media Worker secret binding is configured. Analytics will only record real playback after a licensed video is played and the player receives an analytics session ID.


## TMDB metadata integration

The 2.0 admin draft form can search TMDB through the existing server-side proxy and import a selected movie or TV record's title, year, overview, original language, TMDB ID, poster path, backdrop path and TMDB vote average. Novex Studio manages seasons and episodes manually. TMDB is used only to supply title descriptions and artwork; it never creates, numbers, or imports seasons or episodes. Studio lists uploaded video assets and provides administrator-only individual and bulk deletion, including Cloudflare Stream files and upload records. The viewer catalogue uses the imported poster path for artwork. TMDB credentials remain in the Cloudflare Worker secret binding; they are never sent to browser code.

The proxy source is `tmdb-worker.js`. Deploy this source to the existing `novex-tmdb-proxy` Worker while retaining its existing `TMDB_API_KEY` or `TMDB_ACCESS_TOKEN` secret binding. Its CORS allow-list covers the GitHub Pages origin, the Novex Pages origin and Pages preview subdomains. The browser calls `https://novex-tmdb-proxy.novextech77.workers.dev`.

**Important:** TMDB data is metadata and artwork only; it is not a source of movie files or streaming permission. Selecting a TMDB result creates only a draft record. A title must still have reviewed, verified Zambia streaming rights and a ready Cloudflare Stream asset before the existing playback authorization route will issue a signed playback token. A free/limited-time offer must never bypass those checks.


## Limited-Time Free offers

The `public.limited_time_free_offers` table stores one offer per title with a label, enabled flag, and start/end timestamps. Row-level security allows the public to read only currently active offers; administrators and active content managers can schedule, update, pause, and view all offers. The admin dashboard interprets entered dates as Africa/Lusaka (UTC+02:00).

The viewer dashboard reads active offer rows with the publishable Supabase key and labels eligible catalogue cards. The media Worker independently rechecks the active offer at playback-token issuance. A live offer can temporarily bypass the Premium entitlement requirement, but it never bypasses the published-title check, verified Zambia streaming-rights RPC, episode ownership check, ready primary Cloudflare Stream asset check, or Zambia-only signed playback restrictions. Offer expiry is enforced by the backend clock; no scheduled cron job is needed.

The 2.0 media Worker code was deployed to the separate `novex-stream-media-api` Worker using the content-only upload endpoint, preserving its existing bindings and secret values. The shared `novex-stream-api` viewer Worker was not deployed or modified in Cloudflare; the 2.0 dashboard reads active offer metadata directly from Supabase so the live viewer API remains untouched.


## Movie, series and anime downloads

The media Worker exposes `POST /v1/downloads/prepare`. It is viewer-authenticated and permits movies, short films, and individual series/anime episodes. It checks published status, the selected episode's ownership by the title, a verified active regional licence with both `streaming_allowed` and `download_allowed`, Premium entitlement where applicable, and a ready primary Cloudflare Stream asset. The Worker prepares the Stream MP4, reports progress, and issues a 30-minute signed download token with `downloadable: true` and a territory rule. The browser saves the MP4 to the device's Downloads location.

Every successfully issued link is recorded in the private `download_records` table by the media Worker using its server-only Supabase secret. Viewer history is available through `GET /v1/downloads/history` and is synced to the signed-in account across devices. Admin-only aggregates are available through `GET /v1/admin/downloads`. The table has RLS enabled, no grants for `anon` or `authenticated`, and service-role-only access. The dashboard deliberately labels these as links issued, not completed downloads: browsers cannot reliably confirm that the file finished saving, and Novex cannot scan a device's Downloads folder. MP4 files are ordinary copies and cannot be remotely revoked after the viewer saves them, so only grant this permission when the underlying agreement explicitly allows offline copies. Downloads are billed as Stream delivery minutes.


## Novex-controlled seasons, episodes and video deletion

- Seasons and episodes are created, numbered, edited and deleted by Novex team members in Studio. TMDB cannot import or create either.
- TMDB selection may populate only the description, poster and backdrop. Title name, content type, release year, genre, language, rating, runtime, seasons and episodes remain manually entered and managed by Novex.
- Administrators can delete an individual uploaded video or clear all uploaded video assets. The media Worker removes the associated Cloudflare Stream video, Novex upload-job row and video-asset row. This does not delete title records, season/episode metadata or rights declarations.
