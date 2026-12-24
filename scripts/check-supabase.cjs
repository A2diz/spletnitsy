const { supabase } = require('../lib/supabase.cjs');

async function check() {
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session) throw new Error('Expected a session-free client');
  const response = await fetch(new URL('/auth/v1/settings', process.env.SUPABASE_URL), {
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY },
    redirect: 'error', signal: AbortSignal.timeout(12000)
  });
  console.log('GET /auth/v1/settings', response.status);
  if (!response.ok || !(await response.json()).external) throw new Error('Auth settings unavailable');

  // Verify a real SDK request without reading objects or logging bucket names.
  const result = await supabase.storage.listBuckets({ limit: 1 });
  if (result.error || !Array.isArray(result.data)) throw new Error('Storage: ' + (result.error?.statusCode ?? 'invalid response'));
  console.log('SDK Storage metadata: OK');
}
check().catch(err => {
  console.error('Connection check failed:', err.cause?.code || err.message);
  process.exitCode = 1;
});
