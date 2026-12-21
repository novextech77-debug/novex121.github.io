# Novex Stream 2.0 — Six-month controlled trial and stabilization plan

**Purpose:** prepare Novex Stream 2.0 for a controlled Zambia-first trial, then spend a separate three-month period resolving defects and hardening the service. This is a readiness plan, not a declaration that the platform has passed production acceptance.

## Current release gate (21 December 2026)

| Area | Current state | Trial gate |
|---|---|---|
| Streaming | Secure playback pipeline is deployed; previous user testing reported playback working | Repeat on current build with authorized test accounts and eligible media |
| Content | 3 title records; 1 published short film, 2 drafts | Publish only after rights, asset and playback QA |
| Rights | Published short film licence ends 22 Dec 2026; another title has pending rights | Renew/replace expiring rights and verify territory + download scope |
| Series/anime | The Great Cleric has 3 seasons but 0 episodes; Miraculous has 0 episodes | Add episodes, rights evidence and ready assets before trial |
| Downloads | Signed MP4 flow implemented in code | Test movie and episode downloads end-to-end; verify 30-minute URL expiry and territory denial |
| Analytics | Admin analytics deployed; heartbeat/session reconciliation not fully validated | Compare real playback against server aggregates |
| PWA | Manifest, service worker, public welcome page and original intro added on development branch | Confirm production deployment and Android Chrome installation |
| Android app | No APK/AAB built or signed | Choose domain/package ID; configure TWA or native shell; build signed AAB |
| Search | Public landing page, robots and sitemap added | Attach domain, verify Google Search Console, submit sitemap |
| Premium | Paused | Remain disabled until payment gateway and security review |
| Email reminders | Dashboard warnings active; email sending paused | Keep manual admin reminders; sender domain required before enabling mail |

## Months 1–3 — controlled user trial

### Month 1: internal alpha
- Use only titles with documented rights and territory permissions.
- Run test matrix: Android Chrome, Android WebView/TWA candidate, desktop Chrome/Edge/Firefox, low-bandwidth mobile network.
- Validate registration, login, logout, session expiry, catalogue, playback, episode selection, watch progress, favorites, watchlist and ratings.
- Verify admin-only access, role enforcement, upload recovery, publishing/unpublishing and licence expiry warnings.
- Test download permissions, signed URL expiry, file naming, MP4 preparation and failures.
- Reconcile playback heartbeats with admin analytics.
- Record every issue with severity, steps, expected result, actual result, device/browser and fix version.

### Month 2: invited beta
- Invite a small group of trusted testers; increase access gradually.
- Monitor playback starts, buffering, failed playback, upload processing, download failures, login failures and page errors.
- Collect structured feedback and prioritize blockers over cosmetic requests.
- Test poor network conditions and data-saving behavior.
- Verify content takedown, rights expiry handling and incident response.
- Do not expand catalogue beyond verified rights and operational capacity.

### Month 3: wider controlled trial
- Expand only if Month 1–2 gates pass.
- Run weekly release notes and regression tests.
- Review storage, bandwidth, Stream delivery cost, Worker usage and Supabase usage.
- Conduct backup/restore and admin account recovery drills.
- Produce a trial report: active testers, successful playback rate, failed sessions, download outcomes, critical bugs, rights status and monthly operating cost.
- Decide whether to proceed to the stabilization period or extend the trial.

## Months 4–6 — debugging and hardening

### Month 4: defect elimination
- Fix all critical/high-severity defects.
- Re-run regression tests for auth, catalogue, playback, downloads, episode handling and admin workflows.
- Fix analytics discrepancies and upload recovery edge cases.
- Review security headers, CORS, rate limits, authorization checks, RLS and secret handling.

### Month 5: performance and compatibility
- Optimize initial page load, image loading, caching and mobile responsiveness.
- Test low-end Android devices and limited-bandwidth connections.
- Verify service-worker updates, stale cache recovery and install/update flows.
- Run load tests within provider limits and review costs.
- Validate custom-domain TLS, redirects, sitemap and Search Console coverage.

### Month 6: release candidate
- Freeze features except critical fixes.
- Complete security review, accessibility checks, privacy policy, terms, content complaints/takedown process and support contact.
- Complete Android signing, AAB internal testing and Play Console declarations.
- Complete end-to-end acceptance matrix and disaster recovery test.
- Approve production release only when all hard gates pass.

## Severity rules

- **P0 / Critical:** data exposure, unauthorized playback/download, admin takeover, rights breach, payment/security issue. Stop trial or disable affected feature immediately.
- **P1 / High:** login or playback broadly broken, uploads corrupting content, severe data loss. Fix before expanding trial.
- **P2 / Medium:** feature works with workaround, intermittent issue or device-specific failure. Schedule within stabilization.
- **P3 / Low:** cosmetic, copy or minor layout issue. Batch into normal releases.

## Release acceptance gates

1. At least one fully licensed, published movie with a ready primary asset can play and download in its permitted territories.
2. At least one fully licensed, published series/anime episode can play and download.
3. Rights expiry, revoked rights and territory-denied playback/download are verified.
4. No viewer can access admin pages, analytics data, another user's private data or unauthorized media.
5. Analytics totals reconcile with controlled playback tests.
6. Uploads, processing, resume and failure recovery are verified with real files.
7. PWA install, update and fallback behavior pass Android Chrome testing.
8. Android AAB is signed and passes Play Console internal testing; APK is supplied separately only if sideload distribution is needed.
9. Custom domain, HTTPS, redirects, robots, sitemap and Google Search Console are verified.
10. Privacy, terms, support and content-rights complaint processes are published.
11. No unresolved P0 or P1 issues remain.
12. Premium checkout and recurring billing remain disabled until separately approved.

## Operating rules

- Admin account only; no Creator Dashboard.
- Premium remains paused.
- No title is published without approved rights evidence and ready media.
- No licence is changed, content deleted or title unpublished without an authorized admin decision.
- Automated email reminders remain disabled until a sending domain is verified; the Admin dashboard remains the active expiry-warning surface.
