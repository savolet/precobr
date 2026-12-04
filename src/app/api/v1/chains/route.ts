import { createClient } from '@/lib/supabase/server';
import { jsonFail, jsonOk, optionsResponse } from '@/lib/api/v1';
import { withApiGate } from '@/lib/api/gate';

export const GET = withApiGate('chains', async () => {
  try {
    const supabase = await createClient();

    // `revenue` (a free-text company figure) is deliberately not exposed by the public API.
    const { data, error } = await supabase
      .from('supermarket_chains')
      .select('id, name, short_name, color, stores, last_scan, scan_status, coverage_rate, enabled')
      .order('stores', { ascending: false })
      .limit(500);

    if (error) return jsonFail('chains', error);

    return jsonOk({ data, meta: { total: data?.length ?? 0 } });
  } catch (e: unknown) {
    return jsonFail('chains', e);
  }
});

export async function OPTIONS() {
  return optionsResponse();
}
