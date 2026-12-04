import { createClient } from '@/lib/supabase/server';
import { jsonFail, jsonOk, optionsResponse } from '@/lib/api/v1';
import { withApiGate } from '@/lib/api/gate';

/**
 * GET /api/v1/basket
 * The basic basket (13 items) with the average and cheapest in-stock price per item across chains.
 * Rebuilt on the real tables (cesta_basica_items + cesta_basica_chain_prices): the previous version selected columns
 * and a history table that do not exist and always answered HTTP 500.
 *
 * total_cost is the sum of the per-item average UNIT prices (the same figure the app shows). It does NOT apply the
 * DIEESE monthly quantities, so it is an index of the items, not the cost of a full DIEESE basket.
 */
export const GET = withApiGate('basket', async () => {
  try {
    const supabase = await createClient();

    const [itemsRes, pricesRes, chainsRes] = await Promise.all([
      supabase
        .from('cesta_basica_items')
        .select('id, name, category, unit, quantity, sort_order')
        .order('sort_order', { ascending: true }),
      supabase
        .from('cesta_basica_chain_prices')
        .select('item_id, chain_id, price, in_stock')
        .eq('in_stock', true),
      supabase.from('supermarket_chains').select('id, name, short_name'),
    ]);

    if (itemsRes.error) return jsonFail('basket', itemsRes.error);
    if (pricesRes.error) return jsonFail('basket', pricesRes.error);

    const chainName = new Map((chainsRes.data ?? []).map((c) => [c.id, c.short_name || c.name]));
    const byItem = new Map<string, { chain_id: string; price: number }[]>();
    for (const p of pricesRes.data ?? []) {
      const list = byItem.get(p.item_id) ?? [];
      list.push({ chain_id: p.chain_id, price: Number(p.price) });
      byItem.set(p.item_id, list);
    }

    const items = (itemsRes.data ?? []).map((item) => {
      const prices = byItem.get(item.id) ?? [];
      const avg = prices.length ? prices.reduce((s, p) => s + p.price, 0) / prices.length : null;
      const cheapest = prices.length ? prices.reduce((a, b) => (b.price < a.price ? b : a)) : null;
      return {
        name: item.name,
        category: item.category,
        unit: item.unit,
        quantity: item.quantity,
        avg_price: avg === null ? null : Math.round(avg * 100) / 100,
        cheapest_price: cheapest ? cheapest.price : null,
        cheapest_chain: cheapest ? (chainName.get(cheapest.chain_id) ?? null) : null,
        chains_with_price: prices.length,
      };
    });

    const totalCost = items.reduce((sum, i) => sum + (i.avg_price ?? 0), 0);
    const itemsWithPrice = items.filter((i) => i.avg_price !== null).length;

    return jsonOk(
      {
        data: {
          basket_type: 'basica',
          total_cost: Math.round(totalCost * 100) / 100,
          total_cost_basis:
            'soma dos preços médios unitários dos itens COM preço coletado (sem as quantidades mensais do DIEESE); itens sem preço não entram',
          items_count: items.length,
          items_with_price: itemsWithPrice,
          coverage_note:
            itemsWithPrice < items.length
              ? `${items.length - itemsWithPrice} item(ns) sem preço coletado (hortifruti, carne e pão não fazem parte do catálogo); total_cost não é a cesta DIEESE completa`
              : null,
          items,
        },
      },
      600
    );
  } catch (e: unknown) {
    return jsonFail('basket', e);
  }
});

export async function OPTIONS() {
  return optionsResponse();
}
