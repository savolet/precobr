import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profileRows } = await supabase.rpc('get_my_profile');
    const role = Array.isArray(profileRows) ? profileRows[0]?.role : undefined;
    if (role !== 'admin' && role !== 'master_admin') {
      return NextResponse.json(
        { error: 'Forbidden: apenas Admin e Master Admin' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { preview_email } = body;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    // The Edge Function now requires an admin session (the public anon key is no longer accepted),
    // so forward the caller's own access token.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const accessToken = session?.access_token;
    if (!accessToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload: Record<string, unknown> = { manual: true };
    if (preview_email) {
      const email = String(preview_email).trim();
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: 'preview_email inválido' }, { status: 400 });
      }
      payload.preview_email = email;
    }

    const res = await fetch(`${supabaseUrl}/functions/v1/send-monthly-report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res
      .json()
      .catch(() => ({ error: 'Resposta inválida da função de relatório' }));
    // 502: the upstream Edge Function failed (not this route).
    return NextResponse.json(data, { status: res.ok ? 200 : 502 });
  } catch (error) {
    console.error('[api/trigger-monthly-report]', error);
    return NextResponse.json({ error: 'Erro interno ao gerar o relatório' }, { status: 500 });
  }
}
