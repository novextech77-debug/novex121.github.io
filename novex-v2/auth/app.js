import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, AUTH_REDIRECT_URL } from "./config.js";
import { registerWithNovex, updatePasswordWithNovex } from "./novex-auth.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const $ = (id) => document.getElementById(id);
let mode = "signin";
let recoveryMode = false;

$("year").textContent = new Date().getFullYear();

function notify(message, type = "") {
  const el = $("notice");
  el.textContent = message;
  el.className = "notice " + type;
  el.hidden = false;
}
function clearNotice() { $("notice").hidden = true; $("notice").textContent = ""; }
function setBusy(button, busy, label) {
  button.disabled = busy;
  if (busy) { button.dataset.original = button.textContent; button.textContent = label || "Please wait…"; }
  else if (button.dataset.original) { button.textContent = button.dataset.original; delete button.dataset.original; }
}
function switchMode(next) {
  mode = next; recoveryMode = false; clearNotice();
  $("resendConfirmBtn").hidden = true;
  $("authForm").hidden = false; $("recoveryForm").hidden = true; $("newPasswordForm").hidden = true;
  $("tabs").hidden = false; $("belowRow").hidden = next === "signup";
  $("confirmWrap").hidden = next !== "signup";
  $("passwordHint").hidden = next !== "signup";
  $("heading").textContent = next === "signup" ? "Join Novex." : "Welcome back.";
  $("intro").textContent = next === "signup" ? "Create your account and make room for great stories." : "Sign in to continue watching your favourites.";
  $("submitBtn").innerHTML = next === "signup" ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
  $("password").autocomplete = next === "signup" ? "new-password" : "current-password";
  $("signinTab").classList.toggle("active", next === "signin");
  $("signupTab").classList.toggle("active", next === "signup");
  $("signinTab").setAttribute("aria-selected", String(next === "signin"));
  $("signupTab").setAttribute("aria-selected", String(next === "signup"));
}
$("signinTab").addEventListener("click", () => switchMode("signin"));
$("signupTab").addEventListener("click", () => switchMode("signup"));
$("togglePassword").addEventListener("click", () => {
  const input = $("password");
  input.type = input.type === "password" ? "text" : "password";
  $("togglePassword").textContent = input.type === "password" ? "Show" : "Hide";
});
$("forgotBtn").addEventListener("click", () => {
  clearNotice(); $("authForm").hidden = true; $("tabs").hidden = true; $("belowRow").hidden = true;
  $("recoveryForm").hidden = false; $("heading").textContent = "Reset password.";
  $("intro").textContent = "We'll email you a secure link to choose a new password.";
  $("recoveryEmail").value = $("email").value;
});
$("backBtn").addEventListener("click", () => switchMode("signin"));

function passwordIsStrong(p) {
  return p.length >= 12 && p.length <= 128 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p);
}

$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault(); clearNotice();
  const email = $("email").value.trim();
  const password = $("password").value;
  const button = $("submitBtn");
  if (!email || !password) return notify("Enter your email address and password.", "error");
  if (mode === "signup") {
    if (!passwordIsStrong(password)) return notify("Use 12–128 characters with uppercase, lowercase, a number and a symbol.", "error");
    if (password !== $("confirmPassword").value) return notify("Your passwords do not match.", "error");
  }
  setBusy(button, true, mode === "signup" ? "Checking password…" : "Signing in…");
  try {
    if (mode === "signup") {
      const result = await registerWithNovex({ email, password });
      if (result.session?.access_token && result.session?.refresh_token) {
        await supabase.auth.setSession({ access_token: result.session.access_token, refresh_token: result.session.refresh_token });
      }
      notify("Account request accepted. Check your email for a confirmation link before signing in.", "success");
      $("authForm").reset();
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      notify("You're signed in. Opening Novex…", "success");
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(next === "admin" ? "../admin/" : "../index.html");
    }
  } catch (error) {
    const unconfirmed = mode === "signin" && (error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message || ""));
    if (unconfirmed) $("resendConfirmBtn").hidden = false;
    notify(unconfirmed ? "Your email is not verified yet. Resend the confirmation email, then open its link to finish signing in." : (error.message || "Something went wrong. Please try again."), "error");
  } finally { setBusy(button, false); }
});

$("resendConfirmBtn").addEventListener("click", async () => {
  clearNotice();
  const email = $("email").value.trim();
  if (!email) return notify("Enter your email address first.", "error");
  const button = $("resendConfirmBtn");
  button.disabled = true;
  try {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: AUTH_REDIRECT_URL }
    });
    if (error) throw error;
    notify("A new confirmation email has been requested. Check your inbox and spam folder.", "success");
    button.hidden = true;
  } catch (error) {
    notify(error.message || "Unable to resend the confirmation email. Please try again later.", "error");
  } finally { button.disabled = false; }
});

$("recoveryForm").addEventListener("submit", async (event) => {
  event.preventDefault(); clearNotice();
  const email = $("recoveryEmail").value.trim();
  const button = $("recoveryForm").querySelector("button[type=submit]");
  setBusy(button, true, "Sending…");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: AUTH_REDIRECT_URL });
    if (error) throw error;
    notify("If an account exists for that email, a recovery link has been sent. Check your inbox.", "success");
  } catch (error) { notify(error.message || "Unable to send the recovery email.", "error"); }
  finally { setBusy(button, false); }
});

$("newPasswordForm").addEventListener("submit", async (event) => {
  event.preventDefault(); clearNotice();
  const password = $("newPassword").value;
  if (!passwordIsStrong(password)) return notify("Use 12–128 characters with uppercase, lowercase, a number and a symbol.", "error");
  if (password !== $("newPasswordConfirm").value) return notify("Your passwords do not match.", "error");
  const button = $("newPasswordForm").querySelector("button[type=submit]");
  setBusy(button, true, "Screening password…");
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("Your recovery session is missing or expired. Request a new recovery link.");
    await updatePasswordWithNovex({ newPassword: password, accessToken: session.access_token });
    await supabase.auth.signOut();
    $("newPasswordForm").hidden = true; $("tabs").hidden = false; $("signinTab").click();
    notify("Your password has been updated. Sign in with your new password.", "success");
  } catch (error) { notify(error.message || "Unable to update password.", "error"); }
  finally { setBusy(button, false); }
});

supabase.auth.onAuthStateChange((event, session) => {
  // Supabase returns confirmed users to this page with an access token in the URL hash.
  // Once the client has exchanged it for a session, send them into the Novex website.
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const queryParams = new URLSearchParams(window.location.search);
  const confirmationError =
    hashParams.get("error_description") || hashParams.get("error") ||
    queryParams.get("error_description") || queryParams.get("error");
  const hasAuthCallback = hashParams.has("access_token") || queryParams.has("code");
  if (confirmationError) {
    history.replaceState({}, document.title, window.location.pathname);
    notify("Email confirmation could not be completed. The link may have expired. Request a new confirmation email and try again.", "error");
  } else if (event === "SIGNED_IN" && session && hasAuthCallback) {
    history.replaceState({}, document.title, window.location.pathname);
    notify("Your email is verified. Welcome to Novex Stream — opening the website…", "success");
    setTimeout(() => window.location.assign("../index.html"), 900);
  }
  if (event === "PASSWORD_RECOVERY" && session) {
    $("authForm").hidden = true; $("recoveryForm").hidden = true; $("tabs").hidden = true; $("belowRow").hidden = true;
    $("newPasswordForm").hidden = false;
    $("heading").textContent = "Choose a new password.";
    $("intro").textContent = "Create a strong password to secure your Novex account.";
    clearNotice();
  }
});
switchMode("signin");
