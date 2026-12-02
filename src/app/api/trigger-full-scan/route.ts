import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const TOTAL_CHUNKS = 10;

export async function POST(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json({ error: 'Missing Supabase configuration' }, { status: 500 });
  }

  // Verify the caller via the Authorization header (user JWT)
  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userToken = authHeader.replace('Bearer ', '');
  // All operations run as the logged-in user (RLS enforces master admin access)
  const userSupabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${userToken}` } },
  });

  const {
    data: { user },
    error: userError,
  } = await userSupabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Check master_admin role only
  let role: string | undefined;
  let callerEmail: string | undefined = user.email ?? undefined;

  const { data: rpcRows } = await userSupabase.rpc('get_my_profile');
  if (Array.isArray(rpcRows) && rpcRows.length > 0) {
    role = rpcRows[0]?.role as string | undefined;
    callerEmail = (rpcRows[0]?.email as string | undefined) ?? callerEmail;
  }

  if (!role) {
    const { data: fallbackRow } = await userSupabase
      .from('user_profiles')
      .select('role, email')
      .eq('id', user.id)
      .maybeSingle();
    role = fallbackRow?.role as string | undefined;
    callerEmail = (fallbackRow?.email as string | undefined) ?? callerEmail;
  }

  if (role !== 'master_admin') {
    return NextResponse.json({ error: 'Forbidden: master_admin only' }, { status: 403 });
  }

  // Refuse to start a second global scan while one is genuinely running (< 3h old)
  const { data: current } = await userSupabase
    .from('scan_progress')
    .select('status, started_at')
    .eq('scan_id', 'latest')
    .maybeSingle();
  if (current?.status === 'running' && current.started_at) {
    const ageMs = Date.now() - new Date(current.started_at).getTime();
    if (ageMs < 3 * 60 * 60 * 1000) {
      return NextResponse.json(
        {
          error:
            'Já existe uma varredura global em andamento. Aguarde ou interrompa antes de iniciar outra.',
        },
        { status: 409 }
      );
    }
  }

  // Reset / upsert scan_progress to running. The browser then executes the chunks one by
  // one (serverless routes cannot keep timers alive after responding).
  const { error: progressError } = await userSupabase.from('scan_progress').upsert(
    {
      scan_id: 'latest',
      triggered_by: user.id,
      total_chunks: TOTAL_CHUNKS,
      completed_chunks: 0,
      status: 'running',
      started_at: new Date().toISOString(),
      completed_at: null,
      error_message: null,
    },
    { onConflict: 'scan_id' }
  );

  if (progressError) {
    return NextResponse.json({ error: progressError.message }, { status: 500 });
  }

  await userSupabase.from('audit_logs').insert({
    user_id: user.id,
    action: 'full_scan_triggered',
    entity_type: 'scan_run',
    details: {
      mode: 'full_varredura',
      total_chunks: TOTAL_CHUNKS,
      triggered_by: callerEmail ?? user.email,
    },
  });

  return NextResponse.json({
    ok: true,
    message: 'Varredura global iniciada: os 10 lotes serão executados em sequência.',
    totalChunks: TOTAL_CHUNKS,
  });
}
