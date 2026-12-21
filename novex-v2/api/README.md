# Novex Stream 2.0 — Media API

The media API is a separate Cloudflare Worker so video ingestion can be deployed and secured independently of the existing viewer API.

- Worker: `novex-stream-media-api`
- URL: `https://novex-stream-media-api.novextech77.workers.dev`
- Source: `media-worker.js`
- Development branch: `novex-stream-2.0-development`
- R2 binding: `NOVEX_ASSETS` → `novex-assets` (EU jurisdiction)
- Supabase connection: publishable key and project URL only; no service-role key.

## Upload workflow

1. Studio calls `POST /v1/admin/uploads` with a Supabase access token and a title ID.
2. The Worker verifies the Supabase session, admin/content-manager role, title visibility, and a currently valid verified streaming licence that includes Zambia (`ZM`).
3. The Worker creates a `video_assets` row and a `novex_upload_jobs` row using the user's JWT, so Supabase RLS remains in force.
4. Studio starts a TUS upload against the returned `upload_endpoint`.
5. The Worker validates the upload job and file length, then provisions a one-time TUS endpoint with Cloudflare Stream. The browser uploads directly to Stream; the Stream API token never reaches the browser.
6. Studio can call `GET /v1/admin/uploads/{jobId}` to refresh processing state. The Worker updates the asset and upload-job records when Stream reports ready or error.

Current limits: 10 GB per file and a maximum video duration reservation of 10,800 seconds (3 hours). TUS is used for resumable uploads, including files over 200 MB.

## Required secret — manual setup

The Worker is deployed, but upload creation returns HTTP 503 until the secret below is configured.

1. In Cloudflare, open **My Profile → API Tokens → Create Token → Custom Token**.
2. Grant only the account-scoped **Stream Read** and **Stream Write** permissions for the Novex Cloudflare account.
3. Create the token. Do not paste it into ChatGPT, GitHub, source code, or the admin page.
4. Open **Workers & Pages → novex-stream-media-api → Settings → Variables and Secrets**.
5. Add a **Secret** named exactly `CLOUDFLARE_STREAM_API_TOKEN`, paste the token into Cloudflare's secret field, and save/deploy the Worker.
6. Open `/health` on the Worker. It should report `stream_configured: true`.

The account ID is already configured as a non-secret Worker variable. The Supabase URL and publishable key are also non-secret Worker variables. The R2 bucket binding is present but is not yet used by the video-ingestion routes.

## API routes

- `GET /health` — non-sensitive service/configuration status.
- `POST /v1/admin/uploads` — create a protected upload job.
- `POST /v1/admin/uploads/{jobId}/tus` — provision the one-time TUS upload URL.
- `GET /v1/admin/uploads/{jobId}` — refresh processing state.

## Important limitations

- Uploads are limited to content managers and admins; the test creator account is not automatically granted upload access.
- A title must have a verified, active streaming licence for Zambia before an upload can be provisioned.
- The admin website is still on the development branch and is not deployed.
- No playback URL is published by this workflow. Playback token generation and player integration are separate work.
- Poster/backdrop/subtitle R2 uploads and Stream webhooks are not implemented yet.
- The Stream secret must be set manually in Cloudflare. No token is committed to this repository.
- End-to-end upload testing still requires the secret, a verified ZM licence, and a permitted Studio account.

## Security note

Supabase RLS remains the database authorization layer. The media Worker checks the JWT through Supabase Auth and uses the user's JWT for database writes; it does not use a service-role key. The project migration also revokes table-level privileges that bypass RLS from the existing public tables. Default-privilege changes could not be applied by the current database migration role, so future table migrations must include the same explicit privilege revocation.
