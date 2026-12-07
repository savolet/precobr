'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import {
  Code2,
  Globe,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Zap,
  Lock,
  RefreshCw,
} from 'lucide-react';

interface Endpoint {
  method: 'GET';
  path: string;
  description: string;
  params?: { name: string; type: string; required: boolean; description: string }[];
  example: string;
  response: string;
}

const BASE_URL = 'https://precobr.com.br/api/v1';

const endpoints: Endpoint[] = [
  {
    method: 'GET',
    path: '/api/v1/products',
    description: 'Lista todos os produtos rastreados com preços médios e variações.',
    params: [
      {
        name: 'search',
        type: 'string',
        required: false,
        description: 'Filtrar por nome do produto',
      },
      {
        name: 'category',
        type: 'string',
        required: false,
        description: 'Filtrar por categoria (ex: Carnes, Laticínios)',
      },
      {
        name: 'limit',
        type: 'integer',
        required: false,
        description: 'Máximo de resultados (padrão: 50, máx: 200)',
      },
      {
        name: 'offset',
        type: 'integer',
        required: false,
        description: 'Paginação — deslocamento inicial (padrão: 0)',
      },
      {
        name: 'sort',
        type: 'string',
        required: false,
        description: 'Campo de ordenação: name, avg_price, weekly_change',
      },
      {
        name: 'order',
        type: 'string',
        required: false,
        description: 'Direção: asc (padrão) ou desc',
      },
    ],
    example: `${BASE_URL}/products?search=arroz&limit=10`,
    response: `{
  "data": [
    {
      "id": "arroz-tipo-1-5kg",
      "name": "Arroz Tipo 1 5kg",
      "brand": "Tio João",
      "category": "Grãos",
      "avg_price": 24.90,
      "weekly_change": -1.2,
      "monthly_change": 2.4,
      "min_price": 21.99,
      "max_price": 27.50,
      "cheapest_chain": "atacadao",
      "scan_count": 48
    }
  ],
  "meta": { "total": 1, "limit": 10, "offset": 0, "returned": 1 }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/products/{id}',
    description: 'Retorna detalhes completos de um produto específico, incluindo preços por rede.',
    params: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'ID único do produto (path parameter)',
      },
    ],
    example: `${BASE_URL}/products/arroz-tipo-1-5kg`,
    response: `{
  "data": {
    "id": "arroz-tipo-1-5kg",
    "name": "Arroz Tipo 1 5kg",
    "avg_price": 24.90,
    "chain_prices": [
      {
        "chain_id": "atacadao",
        "price": 21.99,
        "in_stock": true,
        "price_change": -0.5,
        "scanned_at": "2026-09-14T10:00:00Z"
      }
    ]
  }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/chains',
    description: 'Lista todas as redes de supermercados monitoradas com status de cobertura.',
    params: [],
    example: `${BASE_URL}/chains`,
    response: `{
  "data": [
    {
      "id": "atacadao",
      "name": "Atacadão",
      "short_name": "ATC",
      "stores": 320,
      "coverage_rate": 94.5,
      "scan_status": "success",
      "last_scan": "2026-09-14T08:30:00Z",
      "enabled": true
    }
  ],
  "meta": { "total": 8 }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/price-trends',
    description: 'Série temporal de inflação semanal comparada ao IPCA oficial.',
    params: [
      {
        name: 'limit',
        type: 'integer',
        required: false,
        description: 'Número de semanas (padrão: 35, máx: 100)',
      },
    ],
    example: `${BASE_URL}/price-trends?limit=12`,
    response: `{
  "data": [
    {
      "week_date": "2026-09-08",
      "week_label": "Sem 36/2026",
      "inflacao": 0.42,
      "ipca": 0.38,
      "produtos": 1247
    }
  ],
  "summary": {
    "latest_week": "2026-09-08",
    "latest_inflacao": 0.42,
    "latest_ipca": 0.38,
    "weeks_tracked": 12
  },
  "meta": { "total": 12, "limit": 12 }
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/basket',
    description: 'Custo atual da cesta básica com itens detalhados e histórico mensal.',
    params: [
      {
        name: 'type',
        type: 'string',
        required: false,
        description: 'Tipo: basica (padrão), ampliada, essencial',
      },
      {
        name: 'limit',
        type: 'integer',
        required: false,
        description: 'Meses de histórico (padrão: 12, máx: 52)',
      },
    ],
    example: `${BASE_URL}/basket?type=basica&limit=6`,
    response: `{
  "data": {
    "basket_type": "basica",
    "total_cost": 847.32,
    "items_count": 25,
    "items": [
      {
        "product_name": "Arroz Tipo 1 5kg",
        "category": "Grãos",
        "unit": "5kg",
        "quantity": 1,
        "avg_price": 24.90,
        "monthly_change": 2.4,
        "cheapest_chain": "atacadao",
        "cheapest_price": 21.99
      }
    ],
    "history": [
      {
        "month_date": "2026-09-01",
        "month_label": "Set/2026",
        "total_cost": 847.32,
        "monthly_change_pct": 1.2
      }
    ]
  }
}`,
  },
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
    >
      {copied ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
      {copied ? 'Copiado!' : 'Copiar'}
    </button>
  );
}

function EndpointCard({ endpoint }: { endpoint: Endpoint }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border border-slate-700 rounded-xl overflow-hidden bg-slate-800/50">
      <button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-5 py-4 hover:bg-slate-700/40 transition-colors text-left"
      >
        <span className="shrink-0 px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
          GET
        </span>
        <code className="text-sm font-mono text-slate-200 flex-1">{endpoint.path}</code>
        <span className="text-xs text-slate-400 hidden sm:block">{endpoint.description}</span>
        {open ? (
          <ChevronDown size={16} className="text-slate-400 shrink-0" />
        ) : (
          <ChevronRight size={16} className="text-slate-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-700 px-5 py-5 space-y-5">
          <p className="text-sm text-slate-300">{endpoint.description}</p>

          {endpoint.params && endpoint.params.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Parâmetros
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b border-slate-700">
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Nome
                      </th>
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Tipo
                      </th>
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Obrigatório
                      </th>
                      <th scope="col" className="pb-2 font-medium">
                        Descrição
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {endpoint.params.map((p) => (
                      <tr key={p.name}>
                        <td className="py-2 pr-4">
                          <code className="text-xs text-blue-400">{p.name}</code>
                        </td>
                        <td className="py-2 pr-4">
                          <span className="text-xs text-slate-400">{p.type}</span>
                        </td>
                        <td className="py-2 pr-4">
                          {p.required ? (
                            <span className="text-xs text-red-400">sim</span>
                          ) : (
                            <span className="text-xs text-slate-500">não</span>
                          )}
                        </td>
                        <td className="py-2 text-xs text-slate-300">{p.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Exemplo de Requisição
              </h4>
              <CopyButton text={endpoint.example} />
            </div>
            <div className="bg-slate-900 rounded-lg p-3 overflow-x-auto">
              <code className="text-xs text-green-400 font-mono break-all">{endpoint.example}</code>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Resposta (JSON)
              </h4>
              <CopyButton text={endpoint.response} />
            </div>
            <div className="bg-slate-900 rounded-lg p-3 overflow-x-auto">
              <pre className="text-xs text-slate-300 font-mono whitespace-pre">
                {endpoint.response}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ApiPublicaPage() {
  const [copiedBase, setCopiedBase] = useState(false);

  const handleCopyBase = () => {
    navigator.clipboard.writeText(BASE_URL);
    setCopiedBase(true);
    setTimeout(() => setCopiedBase(false), 2000);
  };

  return (
    <AppLayout>
      <div className="min-h-screen bg-slate-900 text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
          {/* Header */}
          <div className="flex items-start gap-4">
            <div className="p-3 bg-blue-500/10 rounded-xl border border-blue-500/20">
              <Code2 size={28} className="text-blue-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">API Pública PrecoBR</h1>
              <p className="text-slate-400 mt-1 text-sm">
                Acesse dados de preços, redes, tendências e cesta básica diretamente via REST API.
                Sem chave: produtos e redes (até 60 pedidos por hora). Cesta básica e tendências
                exigem chave de um plano pago — veja /api-planos.
              </p>
            </div>
          </div>

          {/* Info cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex items-start gap-3">
              <Globe size={18} className="text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-white">Acesso Público</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sem API key. CORS habilitado para qualquer origem.
                </p>
              </div>
            </div>
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex items-start gap-3">
              <RefreshCw size={18} className="text-blue-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-white">Cache Inteligente</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Respostas cacheadas por 5–10 min para alta performance.
                </p>
              </div>
            </div>
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex items-start gap-3">
              <Zap size={18} className="text-yellow-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-white">Somente Leitura</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Apenas métodos GET. Dados nunca são modificados.
                </p>
              </div>
            </div>
          </div>

          {/* Base URL */}
          <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-300 mb-3">URL Base</h2>
            <div className="flex items-center gap-3 bg-slate-900 rounded-lg px-4 py-3">
              <code className="text-sm font-mono text-emerald-400 flex-1">{BASE_URL}</code>
              <button
                onClick={handleCopyBase}
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors shrink-0"
              >
                {copiedBase ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
                {copiedBase ? 'Copiado!' : 'Copiar'}
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              Todas as respostas são em <code className="text-slate-400">application/json</code> com
              encoding UTF-8.
            </p>
          </div>

          {/* Quick start */}
          <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-300 mb-3">Início Rápido</h2>
            <div className="space-y-3">
              {[
                { label: 'cURL', code: `curl "${BASE_URL}/products?limit=5"` },
                {
                  label: 'JavaScript (fetch)',
                  code: `const res = await fetch('${BASE_URL}/price-trends');\nconst { data, summary } = await res.json();`,
                },
                {
                  label: 'Python (requests)',
                  code: `import requests\ndata = requests.get('${BASE_URL}/chains').json()`,
                },
              ].map((ex) => (
                <div key={ex.label}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-slate-500">{ex.label}</span>
                    <CopyButton text={ex.code} />
                  </div>
                  <div className="bg-slate-900 rounded-lg p-3 overflow-x-auto">
                    <pre className="text-xs text-slate-300 font-mono whitespace-pre">{ex.code}</pre>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Endpoints */}
          <div>
            <h2 className="text-lg font-semibold text-white mb-4">Endpoints Disponíveis</h2>
            <div className="space-y-3">
              {endpoints.map((ep) => (
                <EndpointCard key={ep.path} endpoint={ep} />
              ))}
            </div>
          </div>

          {/* Rate limits / notes */}
          <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-5">
            <div className="flex items-start gap-3">
              <Lock size={16} className="text-amber-400 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-amber-300">Limites e Uso Responsável</p>
                <ul className="text-xs text-slate-400 space-y-1 list-disc list-inside">
                  <li>Máximo de 200 requisições por minuto por IP.</li>
                  <li>Dados atualizados semanalmente via varredura automática.</li>
                  <li>Para uso comercial intensivo, entre em contato para acordo de SLA.</li>
                  <li>Dados referentes ao estado de Alagoas, Brasil.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
