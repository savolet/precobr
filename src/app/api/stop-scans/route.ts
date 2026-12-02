import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json({ error: 'Missing Supabase configuration' }, { status: 500 });
  }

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

  const nowIso = new Date().toISOString();

  // 1. Cancel the global queue so pending chunks are no longer dispatched
  const { data: cancelledProgress, error: progressError } = await userSupabase
    .from('scan_progress')
    .update({
      status: 'cancelled',
      completed_at: nowIso,
      error_message: 'Cancelada manualmente',
    })
    .eq('status', 'running')
    .select('scan_id');

  if (progressError) {
    const msg = progressError.message ?? '';
    const tableMissing =
      progressError.code === 'PGRST205' ||
      progressError.code === '42P01' ||
      msg.includes('scan_progress');
    if (!tableMissing) {
      return NextResponse.json({ error: progressError.message }, { status: 500 });
    }
  }

  // 2. Mark every run still flagged as running as cancelled (clears stuck ones)
  let cancelledRuns: { id: string }[] | null = null;
  const { data: cancelledData, error: runsError } = await userSupabase
    .from('scan_runs')
    .update({ run_status: 'cancelled' })
    .eq('run_status', 'running')
    .select('id');
  cancelledRuns = cancelledData;

  if (runsError) {
    const enumMissing =
      runsError.code === '22P02' || (runsError.message ?? '').includes('scan_run_status_type');
    if (!enumMissing) {
      return NextResponse.json({ error: runsError.message }, { status: 500 });
    }
    // Fallback while the 'cancelled' enum value is not yet applied: use 'failed'
    const { data: fallbackData, error: fallbackError } = await userSupabase
      .from('scan_runs')
      .update({ run_status: 'failed' })
      .eq('run_status', 'running')
      .select('id');
    if (fallbackError) {
      return NextResponse.json({ error: fallbackError.message }, { status: 500 });
    }
    cancelledRuns = fallbackData;
  }

  // 3. Release chains left in a "running" state
  const { error: chainsResetError } = await userSupabase
    .from('supermarket_chains')
    .update({ scan_status: 'error' })
    .eq('scan_status', 'running');
  if (chainsResetError)
    console.error('[api/stop-scans] chain status reset failed:', chainsResetError.message);

  const { error: auditError } = await userSupabase.from('audit_logs').insert({
    user_id: user.id,
    action: 'scans_stopped',
    entity_type: 'scan_run',
    details: {
      stopped_runs: cancelledRuns?.length ?? 0,
      stopped_queue: cancelledProgress?.length ?? 0,
      triggered_by: callerEmail,
    },
  });
  if (auditError) console.error('[api/stop-scans] audit log failed:', auditError.message);

  return NextResponse.json({
    ok: true,
    stoppedRuns: cancelledRuns?.length ?? 0,
    stoppedQueue: cancelledProgress?.length ?? 0,
    message: `Varreduras interrompidas: ${cancelledRuns?.length ?? 0} execução(ões) e ${cancelledProgress?.length ?? 0} fila(s) global(is) canceladas.`,
  });
}
