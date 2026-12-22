// Deletes the calling student's account and every row that belongs to it.
// Runs with the service role, so the student's own session can never reach
// another student's data. Deployed with: supabase functions deploy delete-account
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return new Response(JSON.stringify({ error: 'not signed in' }), { status: 401 });

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData || !userData.user) {
    return new Response(JSON.stringify({ error: 'not signed in' }), { status: 401 });
  }
  const id = userData.user.id;

  await admin.from('answers').delete().eq('user_id', id);
  await admin.from('profiles').delete().eq('id', id);
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  return new Response(JSON.stringify({ deleted: true }), { headers: { 'content-type': 'application/json' } });
});
