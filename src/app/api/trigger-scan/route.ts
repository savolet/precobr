import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';

export async function POST() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json({ error: 'Missing Supabase configuration' }, { status: 500 });
  }

  // Only admin and master_admin may trigger scans; the scan then runs with THEIR session
  let accessToken: string | undefined;
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // read-only in this route
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profileRows } = await supabase.rpc('get_my_profile');
    const role = Array.isArray(profileRows) ? profileRows[0]?.role : undefined;

    if (role !== 'master_admin') {
      return NextResponse.json(
        { error: 'Forbidden: apenas o Master Admin pode iniciar varreduras manuais' },
        { status: 403 }
      );
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();
    accessToken = session?.access_token;
  } catch (err) {
    console.error('[trigger-scan] auth check error:', err);
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!accessToken) {
    return NextResponse.json({ error: 'Sessão inválida. Faça login novamente.' }, { status: 401 });
  }

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/weekly-price-scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
      },
      body: JSON.stringify({ manual: true }),
    });

    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    if (!response.ok) {
      console.error('[trigger-scan] Edge Function error:', response.status, text);
      return NextResponse.json(
        { error: 'Edge Function returned error', status: response.status, detail: data },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    console.error('[trigger-scan] fetch error:', err);
    console.error('[api/trigger-scan]', err);
    return NextResponse.json({ error: 'Erro interno ao iniciar a varredura' }, { status: 500 });
  }
}
