import { createClient } from '@/lib/supabase/server';
import { intParam, jsonFail, jsonOk, optionsResponse } from '@/lib/api/v1';
import { withApiGate } from '@/lib/api/gate';

export const GET = withApiGate('price-trends', async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const limit = intParam(searchParams.get('limit'), 35, 1, 100);

    const supabase = await createClient();

    const { data, error } = await supabase
      .from('inflation_metrics')
      .select('week_date, week_label, inflacao, ipca, produtos')
      .order('week_date', { ascending: true })
      .limit(limit);

    if (error) return jsonFail('price-trends', error);

    const latest = data && data.length > 0 ? data[data.length - 1] : null;
    const summary = latest
      ? {
          latest_week: latest.week_date,
          latest_inflacao: latest.inflacao,
          latest_ipca: latest.ipca,
          weeks_tracked: data.length,
        }
      : null;

    return jsonOk({ data, summary, meta: { total: data?.length ?? 0, limit } }, 600);
  } catch (e: unknown) {
    return jsonFail('price-trends', e);
  }
});

export async function OPTIONS() {
  return optionsResponse();
}
