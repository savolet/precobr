'use client';

import React, { useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface NfePriceRow {
  item_id: string;
  cnpj_root: string;
  basis: 'kg' | 'dz';
  price_kg: number | string;
  n_itens: number;
  n_notas: number;
  data_ref: string;
}
interface RedeRow {
  cnpj_root: string;
  rede_nome: string;
}
interface ItemRow {
  id: string;
  name: string;
}

// Itens da cesta que as varreduras não coletam. A banana é calculada pelos DOIS tipos de venda que a nota traz, peso (kg) e
// unidade/dúzia (dz), sem converter um no outro: não há peso médio por dúzia definido e a conversão não é inventada.
const LINHAS: { id: string; basis: 'kg' | 'dz'; rotulo?: string }[] = [
  { id: 'cb-carne', basis: 'kg' },
  { id: 'cb-batata', basis: 'kg' },
  { id: 'cb-tomate', basis: 'kg' },
  { id: 'cb-pao', basis: 'kg' },
  { id: 'cb-banana', basis: 'kg', rotulo: 'por kg' },
  { id: 'cb-banana', basis: 'dz', rotulo: 'por dúzia (nota por unidade/dúzia)' },
];

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

/**
 * Preço por kg de itens que as varreduras não cobrem (carne, batata, tomate, pão francês), vindo de notas fiscais
 * importadas em /importar-nfe. Fica FORA do total e da comparação da cesta: são poucas notas por rede e a comparação
 * só vale nos itens que todas as redes têm. Mostra sempre a data e o número de notas, para o leitor julgar a idade.
 */
export default function CestaBasicaNfePrices() {
  const [prices, setPrices] = useState<NfePriceRow[]>([]);
  const [redes, setRedes] = useState<RedeRow[]>([]);
  const [items, setItems] = useState<ItemRow[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const supabase = createClient();
        const [p, r, i] = await Promise.all([
          supabase
            .from('cesta_basica_nfe_prices')
            .select('item_id, cnpj_root, basis, price_kg, n_itens, n_notas, data_ref'),
          supabase.from('nfe_rede_map').select('cnpj_root, rede_nome'),
          supabase
            .from('cesta_basica_items')
            .select('id, name')
            .in('id', Array.from(new Set(LINHAS.map((l) => l.id)))),
        ]);
        if (!alive) return;
        if (p.error || r.error || i.error) {
          console.info(
            'CestaBasicaNfePrices:',
            p.error?.message ?? r.error?.message ?? i.error?.message
          );
          return;
        }
        setPrices((p.data ?? []) as NfePriceRow[]);
        setRedes((r.data ?? []) as RedeRow[]);
        setItems((i.data ?? []) as ItemRow[]);
      } catch (e) {
        console.info('CestaBasicaNfePrices falhou:', e instanceof Error ? e.message : e);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (prices.length === 0) return null;

  const redesComDado = redes.filter((r) => prices.some((p) => p.cnpj_root === r.cnpj_root));
  const nomeItem = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const cell = (itemId: string, cnpj: string, basis: 'kg' | 'dz') =>
    prices.find((p) => p.item_id === itemId && p.cnpj_root === cnpj && p.basis === basis);

  return (
    <section className="card p-5" aria-labelledby="cesta-nfe-titulo">
      <div className="flex items-start gap-3 mb-4">
        <div className="p-2 rounded-lg bg-primary/10 text-primary">
          <Receipt size={18} aria-hidden="true" />
        </div>
        <div>
          <h2 id="cesta-nfe-titulo" className="text-base font-semibold text-foreground">
            Preços de notas fiscais (por kg e por dúzia)
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Itens que as varreduras não cobrem. Mediana dos itens nas notas importadas, na unidade
            em que cada nota vende (kg ou dúzia, sem converter um no outro). Não entra no total nem
            na comparação da cesta: são poucas notas por rede.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Preço por kg, por item e rede, segundo notas fiscais
          </caption>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Item
              </th>
              {redesComDado.map((r) => (
                <th key={r.cnpj_root} scope="col" className="py-2 px-4 font-medium text-right">
                  {r.rede_nome}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LINHAS.map((l) => (
              <tr key={`${l.id}-${l.basis}`} className="border-b border-border/60">
                <th scope="row" className="py-2.5 pr-4 text-left font-medium text-foreground">
                  {nomeItem(l.id)}
                  {l.rotulo && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {l.rotulo}
                    </span>
                  )}
                </th>
                {redesComDado.map((r) => {
                  const c = cell(l.id, r.cnpj_root, l.basis);
                  return (
                    <td key={r.cnpj_root} className="py-2.5 px-4 text-right tabular-nums">
                      {c ? (
                        <>
                          <span className="font-semibold text-foreground">
                            {brl(Number(c.price_kg))}/{l.basis === 'dz' ? 'dz' : 'kg'}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            nota de {dataBr(c.data_ref)} · {c.n_notas}{' '}
                            {c.n_notas === 1 ? 'nota' : 'notas'}
                          </span>
                        </>
                      ) : (
                        <span
                          className="text-muted-foreground"
                          aria-label="sem nota fiscal nesta unidade"
                        >
                          —
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
