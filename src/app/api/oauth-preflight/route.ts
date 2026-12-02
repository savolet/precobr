import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const url: string | undefined = body?.url;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!url || !supabaseUrl || !url.startsWith(`${supabaseUrl}/auth/v1/authorize`)) {
      return NextResponse.json(
        { ok: false, message: 'URL de autorização inválida.' },
        { status: 400 }
      );
    }

    const res = await fetch(url, { method: 'GET', redirect: 'manual' });

    // A valid authorize call responds with a redirect to the provider
    if (res.status >= 300 && res.status < 400) {
      return NextResponse.json({ ok: true });
    }

    let message = `Falha ao iniciar o login (status ${res.status}).`;
    try {
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        const raw: string =
          json?.msg || json?.message || json?.error_description || json?.error || '';
        if (/provider is not enabled|Unsupported provider/i.test(raw)) {
          message =
            'O login com LinkedIn não está habilitado no Supabase. Ative o provedor LinkedIn (OIDC) em Authentication > Providers e informe o Client ID e o Secret.';
        } else if (raw) {
          message = raw;
        }
      } catch {
        if (text) message = text.slice(0, 200);
      }
    } catch {
      // keep default message
    }

    return NextResponse.json({ ok: false, message });
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Não foi possível verificar o login social.' },
      { status: 500 }
    );
  }
}
