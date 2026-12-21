# Novex Stream 2.0 — Authentication integration

This is an isolated integration starter for the password-screening endpoints in
the Cloudflare Worker. It is on the `novex-stream-2.0-development` branch;
the live `main` branch is not changed.

## What this adapter does

- New account creation calls `POST /v1/auth/signup`.
- Password changes call `POST /v1/auth/update-password` with the current
  Supabase access token.
- It does not store passwords or expose a Supabase secret/service-role key.
- Existing sign-in can continue using the Supabase client.

## Add it to the 2.0 registration page

Import `registerWithNovex` from `./novex-auth.js` and call it with the
email and password submitted by the registration form:

```js
const result = await registerWithNovex({ email, password });
// If email confirmation is enabled, tell the user to check their inbox.
// Do not assume result.session exists until email confirmation is complete.
```

## Add it to the password-change / recovery page

After the user follows the Supabase recovery link and the app has a valid
session, pass that session's access token:

```js
const result = await updatePasswordWithNovex({
  newPassword,
  accessToken: session.access_token,
});
```

Use the Supabase client's `resetPasswordForEmail(email, { redirectTo })`
for sending recovery emails. The callback page must establish the recovery
session before calling the Worker password-update route.

## Important security limitation

The Worker checks passwords only when the frontend uses these routes.
Direct requests to Supabase Auth can bypass this fallback unless signup and
password-change entry points are consistently routed through Novex. CORS is
not an access-control boundary. Before public launch, add rate limiting and
abuse protection, verify the live routes end-to-end, and review every signup,
invite, and recovery path. Supabase's native leaked-password protection can
replace this workaround after the project is upgraded to a plan that includes it.

## Current integration status

This adapter is a reusable building block, not a completed UI integration.
The connected repository currently contains the older single-page Novex site
and no registration/login forms. Build the 2.0 auth screens against this
adapter before connecting it to the public site.
