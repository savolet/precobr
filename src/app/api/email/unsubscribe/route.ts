import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Cancelamento de e-mail de relatório SEM login: o token (uuid aleatório) do link é a prova.
// POST: cancela (cliente de e-mail faz isso sozinho no "cancelar inscrição" em um clique, RFC 8058).
// GET: só encaminha para a página com botão, para que robôs que abrem links do e-mail não cancelem por engano.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const t = new URL(request.url).searchParams.get('t') ?? '';
  const target = new URL('/cancelar-email', request.url);
  if (UUID.test(t)) target.searchParams.set('t', t);
  return NextResponse.redirect(target, 303);
}

export async function POST(request: Request) {
  const t = new URL(request.url).searchParams.get('t') ?? '';
  if (!UUID.test(t)) return NextResponse.json({ ok: false, kind: 'invalid' }, { status: 400 });
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
  const { data, error } = await supabase.rpc('email_unsubscribe', { p_token: t });
  if (error) return NextResponse.json({ ok: false, kind: 'error' }, { status: 500 });
  const kind = String(data ?? 'invalid');
  return NextResponse.json(
    { ok: kind !== 'invalid', kind },
    { status: kind === 'invalid' ? 404 : 200 }
  );
}
