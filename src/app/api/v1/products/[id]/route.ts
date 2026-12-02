import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { jsonFail, jsonOk, optionsResponse } from '@/lib/api/v1';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const supabase = await createClient();

    const { data: product, error: productError } = await supabase
      .from('products')
      .select(
        'id, name, brand, category, subcategory, ean, unit, avg_price, weekly_change, monthly_change, yearly_change, min_price, max_price, cheapest_chain, most_expensive_chain, price_spread, scan_count, last_updated'
      )
      .eq('id', id)
      .maybeSingle();

    // A database failure is a 500; only a missing row is a 404 (it used to mask real errors as "not found").
    if (productError) return jsonFail('products/[id]', productError);
    if (!product) {
      return NextResponse.json({ error: 'Produto não encontrado' }, { status: 404 });
    }

    const { data: prices, error: pricesError } = await supabase
      .from('chain_prices')
      .select('chain_id, price, in_stock, price_change, scanned_at')
      .eq('product_id', id)
      .order('scanned_at', { ascending: false })
      .limit(50);

    return jsonOk({
      data: {
        ...product,
        chain_prices: pricesError ? [] : (prices ?? []),
      },
    });
  } catch (e: unknown) {
    return jsonFail('products/[id]', e);
  }
}

export async function OPTIONS() {
  return optionsResponse();
}
