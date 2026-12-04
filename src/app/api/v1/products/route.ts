import { createClient } from '@/lib/supabase/server';
import { escapeLike, intParam, jsonFail, jsonOk, optionsResponse, sortParam } from '@/lib/api/v1';
import { withApiGate } from '@/lib/api/gate';

const SORTABLE = [
  'name',
  'brand',
  'category',
  'avg_price',
  'weekly_change',
  'monthly_change',
  'yearly_change',
  'price_spread',
  'last_updated',
] as const;

export const GET = withApiGate('products', async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const category = searchParams.get('category') || '';
    const limit = intParam(searchParams.get('limit'), 50, 1, 200);
    const offset = intParam(searchParams.get('offset'), 0, 0, 1_000_000);
    const sort = sortParam(searchParams.get('sort'), SORTABLE, 'name');
    const order = searchParams.get('order') === 'desc' ? false : true;

    const supabase = await createClient();
    let query = supabase
      .from('products')
      .select(
        'id, name, brand, category, subcategory, ean, unit, avg_price, weekly_change, monthly_change, yearly_change, min_price, max_price, cheapest_chain, most_expensive_chain, price_spread, scan_count, last_updated',
        { count: 'exact' }
      )
      .eq('product_status', 'tracked')
      .order(sort, { ascending: order })
      .range(offset, offset + limit - 1);

    if (search) {
      query = query.ilike('name', `%${escapeLike(search.slice(0, 80))}%`);
    }
    if (category) {
      query = query.eq('category', category);
    }

    const { data, error, count } = await query;

    if (error) return jsonFail('products', error);

    return jsonOk({
      data,
      meta: { total: count ?? 0, limit, offset, returned: data?.length ?? 0 },
    });
  } catch (e: unknown) {
    return jsonFail('products', e);
  }
});

export async function OPTIONS() {
  return optionsResponse();
}
