'use client';

import React, { useMemo } from 'react';
import { useCestaBasicaData, LoadingSkeleton, ErrorState } from './cestaBasicaUtils';
import { buildCoverage, ITEM_COVERAGE_NOTES } from '@/lib/cestaCoverage';

/**
 * Cobertura da cesta: TODAS as redes habilitadas, quantos dos itens têm preço real e por que faltam os demais.
 * Transparência antes de tudo: rede sem preço aparece com o motivo e nunca recebe valor inventado.
 */
export default function CestaBasicaCoverage() {
  const { items, chainPrices, enabledChains, loading, error } = useCestaBasicaData();
  const rows = useMemo(
    () => buildCoverage(items, chainPrices, enabledChains),
    [items, chainPrices, enabledChains]
  );
  const itemNotes = useMemo(
    () =>
      items
        .filter((i) => ITEM_COVERAGE_NOTES[i.id])
        .map((i) => ({ name: i.name, note: ITEM_COVERAGE_NOTES[i.id] })),
    [items]
  );

  if (loading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error} />;
  if (!rows.length) return null;

  const withPrice = rows.filter((r) => r.covered > 0).length;
  const complete = rows.filter((r) => r.covered === r.total && r.total > 0).length;

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h2 className="section-header">Cobertura por rede</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {withPrice} de {rows.length} redes habilitadas têm preço · {complete} com os{' '}
          {items.length} itens completos. Onde falta, mostramos o motivo: nunca preenchemos com
          valor de outro estado ou estimado.
        </p>
      </div>
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30 text-left text-muted-foreground">
              <th scope="col" className="px-5 py-3 font-medium">
                Rede
              </th>
              <th scope="col" className="px-3 py-3 font-medium whitespace-nowrap">
                Itens com preço
              </th>
              <th scope="col" className="px-5 py-3 font-medium">
                O que falta e por quê
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const pct = r.total > 0 ? Math.round((r.covered / r.total) * 100) : 0;
              return (
                <tr key={r.chain.id} className="border-b border-border/50 align-top">
                  <td className="px-5 py-3 font-medium" style={{ color: r.chain.color }}>
                    {r.chain.name}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                    <span className="font-semibold">
                      {r.covered} de {r.total}
                    </span>{' '}
                    <span className="text-xs text-muted-foreground">({pct}%)</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">
                    {r.note && <div className="mb-1 text-foreground">{r.note}</div>}
                    {r.covered > 0 && r.missing.length > 0 && (
                      <div>Sem preço: {r.missing.join(', ')}.</div>
                    )}
                    {r.covered === r.total && !r.note && <span>Completa.</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {itemNotes.length > 0 && (
        <ul className="px-5 py-3 border-t border-border text-xs text-muted-foreground space-y-1">
          {itemNotes.map((n) => (
            <li key={n.name}>
              <span className="font-medium text-foreground">{n.name}:</span> {n.note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
