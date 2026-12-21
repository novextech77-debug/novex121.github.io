# Novex Stream 2.0 — Android release preparation

## Chosen delivery approach

Use a **Trusted Web Activity (TWA)** for the first Android release. It launches the installed Novex PWA in a verified full-screen Chrome experience, avoiding a second, separate UI implementation while the web app is under active trial. Revisit a native Android client only when native-only features justify the extra maintenance.

## Inputs required before generating a signed package

- Final custom HTTPS domain for Novex Stream.
- Confirmed Android application ID/package name. Suggested candidate: `com.novextech.stream` (must be confirmed before release; Play package IDs are permanent).
- App signing/upload key managed securely outside Git.
- Google Play Console developer account and contact email.
- Final privacy policy, terms, content rating, data-safety answers and support URL.
- Publicly hosted `/.well-known/assetlinks.json` containing the package name and SHA-256 signing-certificate fingerprint.

## Build sequence

1. Register the selected domain and attach it to the Cloudflare Pages project.
2. Update the manifest `id`, `start_url`, `scope`, canonical URLs, robots and sitemap to the final domain.
3. Test PWA installability on Android Chrome, including service-worker update behavior and video playback.
4. Generate the Android TWA project using the confirmed domain, package ID and manifest.
5. Create the signing/upload key locally or in a protected build environment. Never commit the keystore or passwords.
6. Publish `assetlinks.json` at the domain's `.well-known` path and verify Digital Asset Links.
7. Build a signed APK for controlled sideload testing and a signed Android App Bundle (AAB) for Google Play.
8. Run internal testing on multiple Android devices before closed testing or public release.
9. Keep the app package ID, signing key and domain stable across updates.

## Distribution formats

- **APK:** suitable for direct installation/sideload testing and private distribution.
- **AAB:** required for new Google Play app submissions; Play generates device-specific APKs from the uploaded bundle.

## Current status

- PWA foundation and public landing page are in the development branch.
- Original Novex opening animation and app icon are restored.
- No APK/AAB has been built, signed or uploaded.
- Domain, package ID, signing key, Digital Asset Links and Play Console setup are still pending.
- Premium remains disabled; the Android app must not expose a purchase or subscription flow.
