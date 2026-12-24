// Local Node client. No elevated key and no shared participant session.
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || '') ||
    !/^sb_publishable_[\w-]+$/.test(key || '')) {
  throw new Error('Expected SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY');
}
const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
module.exports = { supabase };
