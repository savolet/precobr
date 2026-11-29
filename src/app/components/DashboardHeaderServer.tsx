import { createClient } from '@/lib/supabase/server';

export interface HeaderData {
  chainCount: number;
  lastUpdate: string;
}

function formatBrDateTime(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} às ${get('hour')}:${get('minute')}`;
}

export async function fetchHeaderData(): Promise<HeaderData> {
  try {
    const supabase = await createClient();

    // Chain count: enabled chains only
    const { count: enabledCount } = await supabase
      .from('supermarket_chains')
      .select('id', { count: 'exact', head: true })
      .eq('enabled', true);

    // 1) Latest scan that ACTUALLY saved prices (ignores failed / empty / still-running runs)
    let lastIso: string | null = null;
    const { data: recentResults } = await supabase
      .from('scan_chain_results')
      .select('finished_at, started_at, prices_saved, products_found')
      .order('started_at', { ascending: false })
      .limit(200);

    for (const r of (recentResults ?? []) as Array<Record<string, unknown>>) {
      const saved = Number(r.prices_saved ?? r.products_found ?? 0);
      if (saved > 0) {
        const ts = (r.finished_at as string | null) ?? (r.started_at as string | null);
        if (ts && (!lastIso || new Date(ts) > new Date(lastIso))) lastIso = ts;
      }
    }

    // 2) Always compare with the newest price actually written to chain_prices
    const { data: latestPrice } = await supabase
      .from('chain_prices')
      .select('scanned_at')
      .order('scanned_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const priceIso = (latestPrice?.scanned_at as string | null) ?? null;
    if (priceIso && (!lastIso || new Date(priceIso) > new Date(lastIso))) lastIso = priceIso;

    const lastUpdate = lastIso ? formatBrDateTime(lastIso) : 'Nenhuma varredura com preços salvos';

    return {
      chainCount: enabledCount ?? 0,
      lastUpdate,
    };
  } catch {
    // Network or Supabase error — return safe defaults so the page still renders
    return {
      chainCount: 0,
      lastUpdate: 'Indisponível',
    };
  }
}

export default async function DashboardHeaderServer() {
  const { chainCount, lastUpdate } = await fetchHeaderData();

  return (
    <p className="text-sm text-muted-foreground mt-1">
      {chainCount} redes monitoradas · Última varredura:{' '}
      <span className="font-semibold text-foreground">{lastUpdate}</span>
    </p>
  );
}
