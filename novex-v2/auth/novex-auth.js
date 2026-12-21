/**
 * Novex Stream 2.0 authentication adapter.
 *
 * Routes new signups and password changes through the Cloudflare Worker so
 * the Worker can screen passwords against the Have I Been Pwned range API.
 * Never place a Supabase service-role/secret key in this browser file.
 */

const API_BASE = "https://novex-stream-api.novextech77.workers.dev";

async function request(path, { method = "POST", body, accessToken } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach Novex authentication. Check your connection and try again.");
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.error || payload.msg || payload.message;
    if (response.status === 422) {
      throw new Error(message || "Choose a different password. This password was rejected by security screening.");
    }
    if (response.status === 503) {
      throw new Error("Password security screening is temporarily unavailable. Please try again shortly.");
    }
    throw new Error(message || `Authentication failed (${response.status}).`);
  }
  return payload;
}

/**
 * Register a new user through the password-screening Worker route.
 * Supabase may return no session until the user confirms their email.
 */
export function registerWithNovex({ email, password }) {
  return request("/v1/auth/signup", { body: { email, password } });
}

/**
 * Change the password for the currently authenticated user.
 * Pass the access token from the active Supabase session.
 */
export function updatePasswordWithNovex({ newPassword, accessToken }) {
  if (!accessToken) throw new Error("Your session has expired. Sign in again and retry.");
  return request("/v1/auth/update-password", {
    body: { password: newPassword },
    accessToken,
  });
}
