# Novex Stream 2.0 — Foundation setup

## Decisions locked in
- Keep the current Novex dark/red website identity and improve it incrementally.
- Distribute Android initially as an APK from the official Novex website.
- Anyone may register; creator submissions remain pending until an administrator approves them.
- Monetize through affordable subscriptions and a transparent creator revenue-sharing programme.

## Current repository
The existing static site is in the repository root. It currently uses a client-side TMDB integration and IndexedDB for local library features. This is not yet a secure multi-user streaming backend.

## Phase 1 architecture
- Frontend: preserve the existing HTML/CSS/JavaScript site.
- Backend: Supabase Auth + PostgreSQL with Row Level Security.
- Video objects: private Cloudflare R2 bucket, with uploads performed using short-lived server-issued credentials or signed URLs.
- Playback: encode approved source videos into HLS renditions; issue short-lived playback access after checking subscription or free-content entitlement.
- Android: build a separate Flutter Android client against the same backend. The website remains the primary web experience; an APK is not simply a wrapped website.
- Payments: integrate a payment provider through server-side checkout and verified webhooks. Never trust a client redirect as proof of payment.

## Database starter
Apply `supabase/migrations/0001_initial_schema.sql` to a NEW Supabase project using its SQL Editor. It creates profiles, creator submissions, published titles, subscriptions and a creator ledger with baseline RLS policies.

Important:
- The migration is a foundation, not a complete production billing or upload implementation.
- Set the first administrator role manually from the Supabase SQL Editor after confirming the correct account ID. Never expose service-role credentials.
- The role-protection trigger intentionally prevents users changing their own role.
- Subscription and ledger writes are reserved for trusted server-side payment/webhook and admin operations.
- Do not make the R2 bucket public. Use signed uploads and expiring playback URLs.
- Add file-size/type limits, malware scanning where available, moderation, copyright evidence, takedown workflow and audit logs before public uploads.

## Immediate operator actions
1. Create a Supabase project and keep its project URL and anon/publishable key available for the frontend configuration. Never share the service-role key.
2. Create a private Cloudflare R2 bucket for original uploads and processed video.
3. Configure a server-side upload-signing endpoint and a video processing pipeline before accepting real movie files.
4. Rotate the TMDB credential currently hard-coded in the old `app.js`; remove it from browser code and use the existing Cloudflare Worker secret configuration.
5. Do not announce paid subscriptions until payment webhooks, entitlement checks, refunds and cancellation handling have been tested.

## Next implementation milestone
Connect Supabase Auth to the current website, add viewer/creator registration and a creator submission screen, then build the admin review queue. Only after the approval workflow works should we add video upload and playback.
