'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import DataNotice from '@/components/DataNotice';
import {
  TrendingDown,
  BarChart2,
  Store,
  ArrowDownRight,
  Info,
  Filter,
  Download,
  RefreshCw,
} from 'lucide-react';

interface WholesaleProduct {
  id: string;
  name: string;
  category: string;
  unit: string;
  retailAvg: number;
  wholesalePrice: number;
  wholesaleChain: string;
  savings: number;
  savingsPct: number;
  minQty: number;
  available: boolean;
}

interface WholesaleChain {
  id: string;
  name: string;
  type: 'atacado' | 'hipermarket';
  region: string;
  avgSavings: number;
  productCount: number;
  color: string;
}

const WHOLESALE_CHAINS: WholesaleChain[] = [
  {
    id: 'atacadao',
    name: 'Atacadão',
    type: 'atacado',
    region: 'Nacional',
    avgSavings: 18.4,
    productCount: 312,
    color: 'bg-red-500',
  },
  {
    id: 'assai',
    name: 'Assaí Atacadista',
    type: 'atacado',
    region: 'Nacional',
    avgSavings: 16.9,
    productCount: 287,
    color: 'bg-green-600',
  },
  {
    id: 'makro',
    name: 'Makro',
    type: 'atacado',
    region: 'Nacional',
    avgSavings: 15.2,
    productCount: 245,
    color: 'bg-blue-600',
  },
  {
    id: 'sam',
    name: "Sam's Club",
    type: 'hipermarket',
    region: 'Nacional',
    avgSavings: 14.1,
    productCount: 198,
    color: 'bg-blue-800',
  },
  {
    id: 'tenda',
    name: 'Tenda Atacado',
    type: 'atacado',
    region: 'Sul/Sudeste',
    avgSavings: 17.3,
    productCount: 221,
    color: 'bg-orange-500',
  },
];

const PRODUCTS: WholesaleProduct[] = [
  {
    id: '1',
    name: 'Arroz Tipo 1 5kg',
    category: 'Grãos',
    unit: 'fardo 10kg',
    retailAvg: 49.8,
    wholesalePrice: 38.9,
    wholesaleChain: 'atacadao',
    savings: 10.9,
    savingsPct: 21.9,
    minQty: 1,
    available: true,
  },
  {
    id: '2',
    name: 'Feijão Carioca 1kg',
    category: 'Grãos',
    unit: 'fardo 10kg',
    retailAvg: 89.0,
    wholesalePrice: 68.5,
    wholesaleChain: 'assai',
    savings: 20.5,
    savingsPct: 23.0,
    minQty: 1,
    available: true,
  },
  {
    id: '3',
    name: 'Óleo de Soja 900ml',
    category: 'Óleos',
    unit: 'caixa 20un',
    retailAvg: 159.8,
    wholesalePrice: 124.0,
    wholesaleChain: 'makro',
    savings: 35.8,
    savingsPct: 22.4,
    minQty: 1,
    available: true,
  },
  {
    id: '4',
    name: 'Açúcar Cristal 5kg',
    category: 'Açúcar',
    unit: 'fardo 10kg',
    retailAvg: 59.9,
    wholesalePrice: 44.5,
    wholesaleChain: 'atacadao',
    savings: 15.4,
    savingsPct: 25.7,
    minQty: 1,
    available: true,
  },
  {
    id: '5',
    name: 'Farinha de Trigo 5kg',
    category: 'Farinhas',
    unit: 'fardo 10kg',
    retailAvg: 44.9,
    wholesalePrice: 35.2,
    wholesaleChain: 'assai',
    savings: 9.7,
    savingsPct: 21.6,
    minQty: 1,
    available: true,
  },
  {
    id: '6',
    name: 'Leite Integral 1L',
    category: 'Laticínios',
    unit: 'caixa 12un',
    retailAvg: 95.88,
    wholesalePrice: 79.9,
    wholesaleChain: 'tenda',
    savings: 15.98,
    savingsPct: 16.7,
    minQty: 1,
    available: true,
  },
  {
    id: '7',
    name: 'Macarrão Espaguete 500g',
    category: 'Massas',
    unit: 'caixa 20un',
    retailAvg: 79.8,
    wholesalePrice: 58.0,
    wholesaleChain: 'makro',
    savings: 21.8,
    savingsPct: 27.3,
    minQty: 1,
    available: true,
  },
  {
    id: '8',
    name: 'Café Torrado 500g',
    category: 'Bebidas',
    unit: 'caixa 10un',
    retailAvg: 149.9,
    wholesalePrice: 118.0,
    wholesaleChain: 'sam',
    savings: 31.9,
    savingsPct: 21.3,
    minQty: 1,
    available: true,
  },
  {
    id: '9',
    name: 'Sal Refinado 1kg',
    category: 'Temperos',
    unit: 'fardo 30un',
    retailAvg: 59.7,
    wholesalePrice: 42.0,
    wholesaleChain: 'atacadao',
    savings: 17.7,
    savingsPct: 29.6,
    minQty: 1,
    available: true,
  },
  {
    id: '10',
    name: 'Sabão em Pó 1kg',
    category: 'Limpeza',
    unit: 'caixa 12un',
    retailAvg: 107.88,
    wholesalePrice: 84.0,
    wholesaleChain: 'assai',
    savings: 23.88,
    savingsPct: 22.1,
    minQty: 1,
    available: true,
  },
  {
    id: '11',
    name: 'Detergente 500ml',
    category: 'Limpeza',
    unit: 'caixa 24un',
    retailAvg: 71.76,
    wholesalePrice: 52.8,
    wholesaleChain: 'tenda',
    savings: 18.96,
    savingsPct: 26.4,
    minQty: 1,
    available: true,
  },
  {
    id: '12',
    name: 'Papel Higiênico 30m 12un',
    category: 'Higiene',
    unit: 'fardo 4pcts',
    retailAvg: 159.6,
    wholesalePrice: 124.0,
    wholesaleChain: 'makro',
    savings: 35.6,
    savingsPct: 22.3,
    minQty: 1,
    available: true,
  },
];

const CATEGORIES = [
  'Todos',
  'Grãos',
  'Óleos',
  'Açúcar',
  'Farinhas',
  'Laticínios',
  'Massas',
  'Bebidas',
  'Temperos',
  'Limpeza',
  'Higiene',
];

const CHAIN_COLORS: Record<string, string> = {
  atacadao: 'text-red-600 bg-red-50',
  assai: 'text-green-700 bg-green-50',
  makro: 'text-blue-700 bg-blue-50',
  sam: 'text-blue-900 bg-blue-50',
  tenda: 'text-orange-600 bg-orange-50',
};

const CHAIN_NAMES: Record<string, string> = {
  atacadao: 'Atacadão',
  assai: 'Assaí',
  makro: 'Makro',
  sam: "Sam's Club",
  tenda: 'Tenda',
};

export default function CoberturaAtacadoPage() {
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [selectedChain, setSelectedChain] = useState('todos');
  const [sortBy, setSortBy] = useState<'savings' | 'savingsPct' | 'name'>('savingsPct');

  const filtered = PRODUCTS.filter(
    (p) => selectedCategory === 'Todos' || p.category === selectedCategory
  )
    .filter((p) => selectedChain === 'todos' || p.wholesaleChain === selectedChain)
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'savings') return b.savings - a.savings;
      return b.savingsPct - a.savingsPct;
    });

  const avgSavings = PRODUCTS.reduce((sum, p) => sum + p.savingsPct, 0) / PRODUCTS.length;
  const _totalSavings = PRODUCTS.reduce((sum, p) => sum + p.savings, 0);
  const bestChain = WHOLESALE_CHAINS.reduce(
    (best, c) => (c.avgSavings > best.avgSavings ? c : best),
    WHOLESALE_CHAINS[0]
  );

  return (
    <AppLayout>
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <DataNotice tone="demo" title="Dados ilustrativos">
          Esta tela usa listas fixas no código (redes de atacado, economia média e número de
          produtos) e não consulta preços de atacado: ainda não existe coleta de preços dos
          atacadistas. Os valores servem apenas como exemplo da funcionalidade.
        </DataNotice>
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Store size={22} className="text-primary" />
              <h1 className="page-title">Cobertura de Atacado</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Comparação de preços entre varejo e atacado — Atacadão, Assaí, Makro e outros
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-muted-foreground hover:text-foreground text-sm transition-colors">
              <RefreshCw size={14} />
              Atualizar
            </button>
            <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm hover:opacity-90 transition-opacity">
              <Download size={14} />
              Exportar
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card p-4">
            <p className="text-xs text-muted-foreground mb-1">Economia Média</p>
            <p className="text-2xl font-bold text-success">{avgSavings.toFixed(1)}%</p>
            <p className="text-xs text-muted-foreground mt-1">vs. preço varejo</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-muted-foreground mb-1">Redes Monitoradas</p>
            <p className="text-2xl font-bold text-foreground">{WHOLESALE_CHAINS.length}</p>
            <p className="text-xs text-muted-foreground mt-1">atacadistas ativos</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-muted-foreground mb-1">Produtos Comparados</p>
            <p className="text-2xl font-bold text-foreground">{PRODUCTS.length}</p>
            <p className="text-xs text-muted-foreground mt-1">itens da cesta básica</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-muted-foreground mb-1">Melhor Rede</p>
            <p className="text-lg font-bold text-primary">{bestChain.name}</p>
            <p className="text-xs text-success mt-1">↓ {bestChain.avgSavings}% em média</p>
          </div>
        </div>

        {/* Wholesale Chains Overview */}
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <BarChart2 size={16} className="text-primary" />
            Redes Atacadistas — Visão Geral
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {WHOLESALE_CHAINS.map((chain) => (
              <button
                key={chain.id}
                onClick={() => setSelectedChain(selectedChain === chain.id ? 'todos' : chain.id)}
                className={`p-3 rounded-xl border-2 text-left transition-all duration-150 ${
                  selectedChain === chain.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-card hover:border-primary/40'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className={`w-3 h-3 rounded-full ${chain.color}`} />
                  <span className="text-xs font-semibold text-foreground">{chain.name}</span>
                </div>
                <p className="text-xl font-bold text-success">-{chain.avgSavings}%</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {chain.productCount} produtos
                </p>
                <p className="text-xs text-muted-foreground">{chain.region}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Info banner */}
        <div className="flex items-start gap-3 p-4 rounded-xl bg-blue-50 border border-blue-200">
          <Info size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-blue-700">
            <strong>Como funciona:</strong> Os preços de atacado são coletados nas unidades físicas
            e sites das redes. A comparação é feita com o preço médio do varejo tradicional
            (supermercados). Preços por embalagem de atacado — verifique a quantidade mínima antes
            de comprar.
          </p>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Filter size={13} />
            <span>Categoria:</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {CATEGORIES.map((cat) => (
              <button
                aria-pressed={selectedCategory === cat}
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 ${
                  selectedCategory === cat
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Ordenar:</span>
            <select
              aria-label="Ordenar por"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'savings' | 'savingsPct' | 'name')}
              className="text-xs border border-border rounded-lg px-2 py-1.5 bg-card text-foreground"
            >
              <option value="savingsPct">% Economia</option>
              <option value="savings">R$ Economia</option>
              <option value="name">Nome</option>
            </select>
          </div>
        </div>

        {/* Products Table */}
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Produto
                  </th>
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Categoria
                  </th>
                  <th
                    scope="col"
                    className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Preço Varejo
                  </th>
                  <th
                    scope="col"
                    className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Preço Atacado
                  </th>
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Rede
                  </th>
                  <th
                    scope="col"
                    className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Economia R$
                  </th>
                  <th
                    scope="col"
                    className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Economia %
                  </th>
                  <th
                    scope="col"
                    className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground"
                  >
                    Embalagem
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((product, idx) => (
                  <tr
                    key={product.id}
                    className={`border-b border-border/50 hover:bg-muted/30 transition-colors ${idx % 2 === 0 ? '' : 'bg-muted/10'}`}
                  >
                    <td className="px-4 py-3">
                      <span className="font-medium text-foreground text-xs">{product.name}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-muted-foreground">{product.category}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-xs text-muted-foreground line-through">
                        R$ {product.retailAvg.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-sm font-bold text-success">
                        R$ {product.wholesalePrice.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${CHAIN_COLORS[product.wholesaleChain] || 'text-foreground bg-muted'}`}
                      >
                        {CHAIN_NAMES[product.wholesaleChain] || product.wholesaleChain}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-xs font-semibold text-success flex items-center justify-end gap-0.5">
                        <ArrowDownRight size={12} />
                        R$ {product.savings.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          product.savingsPct >= 25
                            ? 'bg-success/15 text-success'
                            : product.savingsPct >= 15
                              ? 'bg-yellow-100 text-yellow-700'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        -{product.savingsPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-muted-foreground">{product.unit}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-border bg-muted/30 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {filtered.length} produtos exibidos
            </span>
            <span className="text-xs text-muted-foreground">
              Economia total na seleção:{' '}
              <strong className="text-success">
                R$ {filtered.reduce((s, p) => s + p.savings, 0).toFixed(2)}
              </strong>
            </span>
          </div>
        </div>

        {/* Savings Chart by Chain */}
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <TrendingDown size={16} className="text-success" />
            Economia Média por Rede Atacadista
          </h2>
          <div className="space-y-3">
            {WHOLESALE_CHAINS.sort((a, b) => b.avgSavings - a.avgSavings).map((chain) => (
              <div key={chain.id} className="flex items-center gap-3">
                <div className="w-28 text-xs font-medium text-foreground truncate">
                  {chain.name}
                </div>
                <div className="flex-1 h-6 bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full ${chain.color} opacity-80 rounded-full flex items-center justify-end pr-2 transition-all duration-500`}
                    style={{ width: `${(chain.avgSavings / 25) * 100}%` }}
                  >
                    <span className="text-xs font-bold text-white">{chain.avgSavings}%</span>
                  </div>
                </div>
                <div className="w-20 text-xs text-muted-foreground text-right">
                  {chain.productCount} itens
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
