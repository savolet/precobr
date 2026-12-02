import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'basica'; // basica | ampliada | essencial
    const limit = Math.min(parseInt(searchParams.get('limit') || '12'), 52);

    const supabase = await createClient();

    // Fetch basket items
    const { data: items, error: itemsError } = await supabase
      .from('cesta_basica_items')
      .select(
        'product_name, category, unit, quantity, avg_price, monthly_change, cheapest_chain, cheapest_price'
      )
      .eq('basket_type', type)
      .order('category');

    if (itemsError) {
      return NextResponse.json({ error: itemsError.message }, { status: 500 });
    }

    // Fetch basket monthly history
    const { data: history, error: historyError } = await supabase
      .from('cesta_basica_history')
      .select('month_date, month_label, total_cost, monthly_change_pct, basket_type')
      .eq('basket_type', type)
      .order('month_date', { ascending: false })
      .limit(limit);

    const totalCost =
      items?.reduce((sum, item) => {
        return sum + (item.avg_price ?? 0) * (item.quantity ?? 1);
      }, 0) ?? 0;

    return NextResponse.json(
      {
        data: {
          basket_type: type,
          total_cost: parseFloat(totalCost.toFixed(2)),
          items_count: items?.length ?? 0,
          items: items ?? [],
          history: historyError ? [] : (history ?? []),
        },
      },
      {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200',
        },
      }
    );
  } catch (_e: unknown) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
