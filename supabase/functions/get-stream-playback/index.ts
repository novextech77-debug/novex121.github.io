import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://novextech77-debug.github.io",
  "https://novex-stream.pages.dev"
]);
const CLOUDFLARE_ACCOUNT_ID = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "2a71de7010354819af3d133eac0adb11";
const CLOUDFLARE_CUSTOMER_CODE = Deno.env.get("CLOUDFLARE_STREAM_CUSTOMER_CODE") || "fvjwvefjkvk421lu";

function json(body: unknown, status = 200, origin = "") {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://novextech77-debug.github.io",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin"
    }
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  if (req.method === "OPTIONS") return json({ ok: true }, 200, origin);
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in is required." }, 401, origin);

  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ??
      JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
    const cloudflareToken = Deno.env.get("CLOUDFLARE_STREAM_API_TOKEN") || "";
    if (!url || !publicKey || !serviceKey) return json({ error: "Playback service is not configured." }, 503, origin);
    if (!cloudflareToken) return json({ error: "Secure Stream playback is awaiting administrator configuration." }, 503, origin);

    const viewer = createClient(url, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: authData, error: authError } = await viewer.auth.getUser();
    if (authError || !authData.user) return json({ error: "Your session is invalid. Sign in again." }, 401, origin);

    const body = await req.json().catch(() => ({}));
    const assetId = typeof body.asset_id === "string" ? body.asset_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
      return json({ error: "A valid asset_id is required." }, 400, origin);
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: asset, error: assetError } = await admin.from("video_assets")
      .select("id,title_id,episode_id,provider,provider_video_id,processing_status,is_primary")
      .eq("id", assetId).maybeSingle();
    if (assetError) return json({ error: "Could not load this video asset." }, 500, origin);
    if (!asset || asset.provider !== "cloudflare_stream" || asset.processing_status !== "ready" ||
        asset.is_primary !== true || !asset.provider_video_id) {
      return json({ error: "This episode is not ready for playback." }, 404, origin);
    }

    const { data: title, error: titleError } = await admin.from("titles")
      .select("id,title,status").eq("id", asset.title_id).maybeSingle();
    if (titleError) return json({ error: "Could not verify this title." }, 500, origin);
    if (!title || title.status !== "published") return json({ error: "This title is not published." }, 404, origin);

    const today = new Date().toISOString().slice(0, 10);
    const { data: licences, error: licenceError } = await admin.from("content_licenses")
      .select("status,streaming_allowed,territory_codes,starts_at,ends_at")
      .eq("title_id", title.id).eq("status", "verified").eq("streaming_allowed", true)
      .lte("starts_at", today).gte("ends_at", today);
    if (licenceError) return json({ error: "Could not verify streaming rights." }, 500, origin);
    const authorisedTerritory = (licences || []).some((licence: any) =>
      Array.isArray(licence.territory_codes) &&
      (licence.territory_codes.includes("WORLD") || licence.territory_codes.includes("ZM"))
    );
    if (!authorisedTerritory) return json({ error: "Streaming rights are not active for this title in your region." }, 403, origin);

    const tokenResponse = await fetch(
      "https://api.cloudflare.com/client/v4/accounts/" + CLOUDFLARE_ACCOUNT_ID +
      "/stream/" + encodeURIComponent(asset.provider_video_id) + "/token",
      {
        method: "POST",
        headers: { "Authorization": "Bearer " + cloudflareToken, "Content-Type": "application/json" },
        body: JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 21600 })
      }
    );
    const tokenBody = await tokenResponse.json().catch(() => ({}));
    const token = tokenBody?.success && typeof tokenBody?.result?.token === "string" ? tokenBody.result.token : "";
    if (!tokenResponse.ok || !token) {
      console.error("Cloudflare Stream token request failed:", tokenResponse.status);
      return json({ error: "Cloudflare could not prepare secure playback. Please try again later." }, 502, origin);
    }

    return json({
      title_id: title.id,
      asset_id: asset.id,
      player_url: "https://customer-" + CLOUDFLARE_CUSTOMER_CODE + ".cloudflarestream.com/" + encodeURIComponent(token) + "/iframe",
      expires_in: 21600
    }, 200, origin);
  } catch (error) {
    console.error("Secure playback failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Secure playback failed. Please try again." }, 500, origin);
  }
});
