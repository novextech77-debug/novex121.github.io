# Novex secure playback configuration

The `get-stream-playback` Edge Function issues short-lived Cloudflare Stream tokens only after it verifies:
- the viewer has a valid Supabase session;
- the selected video asset is a ready, primary Cloudflare Stream asset;
- the parent title is published; and
- a verified, active streaming licence covers Zambia (`ZM`) or the worldwide territory (`WORLD`).

## Required secret

In Supabase Dashboard → Project Settings → Edge Functions → Secrets, add:

- Name: `CLOUDFLARE_STREAM_API_TOKEN`
- Value: a Cloudflare API token scoped to the Novex account with Cloudflare Stream read/edit permission sufficient to create signed playback tokens.

Do not place this token in website JavaScript, GitHub, or chat.

The Cloudflare account ID and Stream customer code are already configured as non-secret defaults in the function. They can be overridden with `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_STREAM_CUSTOMER_CODE` if the account changes.

After adding the secret, retry playback from a signed-in viewer account. Tokens expire after six hours, long enough for feature-length playback.
