"use strict";

// Set these values from the Supabase Dashboard Connect dialog or Settings > API Keys.
// The publishable/anon key is intended for browser use; never put a secret/service-role key here.
const SUPABASE_URL = "https://bcdegnlfhhsycgktlpkq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_B8XOboiLgWa-pLqsVuXGhw_uJRe5wsM";
window.FINDIT_SUPABASE_URL = SUPABASE_URL;

if (!window.supabase?.createClient) {
    window.FindItConfigError = "Supabase client library did not load. Check your internet connection.";
} else if (SUPABASE_URL.includes("YOUR_PROJECT_REF") || SUPABASE_PUBLISHABLE_KEY.startsWith("YOUR_")) {
    window.FindItConfigError = "Add your Supabase project URL and publishable key in js/supabase-config.js.";
} else {
    window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
    });
}
