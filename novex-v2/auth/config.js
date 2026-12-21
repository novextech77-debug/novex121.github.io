// Public browser configuration only. A Supabase publishable key is designed
// to be used in the browser; never put a service-role/secret key here.
export const SUPABASE_URL = "https://sarkkdelsctleaupnngl.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_p7kKc0QAMcsTcNtcEZYNEg_TiAsnx8g";
export const AUTH_REDIRECT_URL = window.location.href.split("?")[0].split("#")[0];
