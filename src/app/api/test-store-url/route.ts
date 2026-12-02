import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

const HTML_HEADERS: Record<string, string> = {
  ...BROWSER_HEADERS,
  Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
};

function toHost(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

interface ProbeOptions {
  search_path?: string;
  item_regex?: string;
  name_regex?: string;
  price_regex?: string;
  link_regex?: string;
}

type CheckLevel = 'ok' | 'warn' | 'error';

interface ProbeCheck {
  label: string;
  level: CheckLevel;
  detail: string;
}

interface ProbeSample {
  name: string;
  price: number;
  url: string;
}

interface ProbeResult {
  status: 'ok' | 'blocked' | 'error';
  message: string;
  checks: ProbeCheck[];
  samples: ProbeSample[];
  testedUrl?: string;
  term?: string;
  durationMs?: number;
}

const MAX_HTML_BYTES = 3_000_000;

function isBlocked(status: number): boolean {
  return status === 401 || status === 403 || status === 429;
}

function parsePrice(raw: string): number {
  let s = raw.replace(/[^\d.,]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : 0;
}

function stripTags(s: string): string {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function absUrl(host: string, href: string): string {
  if (!href) return `https://${host}`;
  if (/^https?:\/\//i.test(href)) return href;
  return `https://${host}${href.startsWith('/') ? '' : '/'}${href}`;
}

interface RegexCompile {
  re: RegExp | null;
  error?: string;
  groups: number;
}

function compileRegex(pattern: string | undefined, flags: string): RegexCompile {
  if (!pattern || !pattern.trim()) return { re: null, groups: 0 };
  if (pattern.length > 500)
    return { re: null, error: 'Regex muito longa (máx. 500 caracteres)', groups: 0 };
  try {
    const re = new RegExp(pattern, flags);
    const groups = new RegExp(`${pattern}|`).exec('')?.length ?? 1;
    return { re, groups: groups - 1 };
  } catch (e) {
    return {
      re: null,
      error:
        e instanceof Error
          ? e.message.replace(/^Invalid regular expression: /, '')
          : 'Regex inválida',
      groups: 0,
    };
  }
}

class BlockedError extends Error {
  status: number;
  constructor(status: number) {
    super(`BLOCKED:${status}`);
    this.status = status;
  }
}

// ── SSRF guard ────────────────────────────────────────────────────────────────
// The probe fetches a URL typed by an admin. It must never reach the server's own network: loopback, private ranges,
// link-local (cloud metadata at 169.254.169.254) and internal-looking names are refused, and every redirect hop is
// re-validated (a public host can answer 302 -> http://169.254.169.254/...).
const BLOCKED_HOST_SUFFIXES = [
  '.local',
  '.localhost',
  '.internal',
  '.lan',
  '.home.arpa',
  '.intranet',
  '.corp',
];

function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase();
  if (isIP(v) === 6) {
    if (v === '::1' || v === '::') return true;
    if (/^(fc|fd|fe[89ab])/.test(v)) return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isPrivateAddress(mapped[1]) : false;
  }
  const p = v.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

async function assertPublicHost(hostname: string): Promise<void> {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || BLOCKED_HOST_SUFFIXES.some((suffix) => h.endsWith(suffix))) {
    throw new Error('Host não permitido');
  }
  if (isIP(h)) {
    if (isPrivateAddress(h)) throw new Error('Endereço não permitido');
    return;
  }
  const addresses = await lookup(h, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error('O host resolve para um endereço interno');
  }
}

/** fetch() with redirects followed by hand (max 4 hops), validating the destination host at every hop. */
async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= 4; hop++) {
    const parsed = new URL(current);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      throw new Error('Protocolo não permitido');
    await assertPublicHost(parsed.hostname);
    const res = await fetch(current, { ...init, redirect: 'manual' });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    return res;
  }
  throw new Error('Redirecionamentos demais');
}

interface FetchedPage {
  html: string;
  status: number;
  url: string;
  ms: number;
}

async function fetchPage(
  url: string,
  headers: Record<string, string> = HTML_HEADERS
): Promise<FetchedPage> {
  const started = Date.now();
  const res = await safeFetch(url, {
    headers,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (isBlocked(res.status)) throw new BlockedError(res.status);
  const text = res.ok ? (await res.text()).slice(0, MAX_HTML_BYTES) : '';
  return { html: text, status: res.status, url, ms: Date.now() - started };
}

function blockedResult(e: BlockedError, checks: ProbeCheck[], url: string): ProbeResult {
  checks.push({
    label: 'Acesso HTTP',
    level: 'error',
    detail: `Loja bloqueou o acesso automatizado (HTTP ${e.status})`,
  });
  return {
    status: 'blocked',
    message: `Loja bloqueou o acesso automatizado (HTTP ${e.status})`,
    checks,
    samples: [],
    testedUrl: url,
  };
}

function finalize(
  checks: ProbeCheck[],
  samples: ProbeSample[],
  url: string,
  okMsg: string
): ProbeResult {
  const hasError = checks.some((c) => c.level === 'error');
  if (!hasError && samples.length > 0) {
    return { status: 'ok', message: okMsg, checks, samples, testedUrl: url };
  }
  const firstError = checks.find((c) => c.level === 'error');
  return {
    status: 'error',
    message: firstError
      ? `${firstError.label}: ${firstError.detail}`
      : 'Nenhum produto válido extraído',
    checks,
    samples,
    testedUrl: url,
  };
}

// ── VTEX (legacy catalog + intelligent search) ───────────────────────────
interface VtexOffer {
  Price?: number;
  AvailableQuantity?: number;
}
interface VtexProductLike {
  productName?: string;
  link?: string;
  linkText?: string;
  items?: Array<{ sellers?: Array<{ commertialOffer?: VtexOffer }> }>;
}

function vtexSamples(host: string, list: unknown[]): ProbeSample[] {
  const out: ProbeSample[] = [];
  for (const raw of list) {
    const p = raw as VtexProductLike;
    const offer = p.items?.[0]?.sellers?.[0]?.commertialOffer;
    const price = Number(offer?.Price ?? 0);
    if (p.productName && price > 0) {
      out.push({
        name: p.productName,
        price,
        url: p.link ? absUrl(host, p.link) : `https://${host}/${p.linkText ?? ''}/p`,
      });
    }
  }
  return out;
}

async function probeVtexPath(
  host: string,
  path: string,
  checks: ProbeCheck[],
  label: string
): Promise<ProbeSample[] | null> {
  const url = `https://${host}${path}`;
  const page = await fetchPage(url, BROWSER_HEADERS);
  if (page.status !== 200 && page.status !== 206) {
    checks.push({ label, level: 'warn', detail: `HTTP ${page.status}` });
    return null;
  }
  let data: unknown = null;
  try {
    data = JSON.parse(page.html);
  } catch {
    checks.push({
      label,
      level: 'warn',
      detail: 'Resposta não é JSON (a loja pode não usar VTEX)',
    });
    return null;
  }
  const list = Array.isArray(data)
    ? data
    : ((data as { products?: unknown[] } | null)?.products ?? []);
  const samples = vtexSamples(host, Array.isArray(list) ? list : []);
  checks.push({
    label,
    level: samples.length > 0 ? 'ok' : 'warn',
    detail: `${Array.isArray(list) ? list.length : 0} item(ns) no JSON, ${samples.length} com nome e preço (${page.ms} ms)`,
  });
  return samples;
}

async function validateVtex(host: string, term: string, ioFirst: boolean): Promise<ProbeResult> {
  const checks: ProbeCheck[] = [];
  const q = encodeURIComponent(term);
  const legacyPath = `/api/catalog_system/pub/products/search?ft=${q}&_from=0&_to=9`;
  const ioPath = `/api/io/_v/api/intelligent-search/product_search/?query=${q}&count=10&locale=pt-BR`;
  const order = ioFirst
    ? [
        { path: ioPath, label: 'VTEX IO (intelligent search)' },
        { path: legacyPath, label: 'VTEX catálogo legado' },
      ]
    : [{ path: legacyPath, label: 'VTEX catálogo legado' }];
  let samples: ProbeSample[] = [];
  let url = `https://${host}${order[0].path}`;
  try {
    for (const step of order) {
      const found = await probeVtexPath(host, step.path, checks, step.label);
      if (found && found.length > 0) {
        samples = found;
        url = `https://${host}${step.path}`;
        break;
      }
    }
  } catch (e) {
    if (e instanceof BlockedError) return blockedResult(e, checks, url);
    throw e;
  }
  if (samples.length === 0) {
    checks.push({
      label: 'Produtos',
      level: 'error',
      detail:
        'Nenhum produto com preço retornado – verifique o termo de teste e se a loja usa VTEX',
    });
  }
  return finalize(
    checks,
    samples.slice(0, 5),
    url,
    `VTEX respondeu com ${samples.length} produto(s) válidos`
  );
}

// ── Magento ──────────────────────────────────────────────────────────────
async function validateMagento(
  host: string,
  term: string,
  opts: ProbeOptions
): Promise<ProbeResult> {
  const checks: ProbeCheck[] = [];
  const samples: ProbeSample[] = [];
  const pathTpl = opts.search_path?.trim() || '/catalogsearch/result/?q={q}';
  if (opts.search_path?.trim() && !opts.search_path.includes('{q}')) {
    checks.push({
      label: 'Caminho de busca',
      level: 'warn',
      detail: 'O caminho não contém {q}; o termo não será enviado',
    });
  }
  const path = pathTpl.replace('{q}', encodeURIComponent(term));
  const url = absUrl(host, path);

  // 1) GraphQL
  try {
    const gql = `{ products(search: ${JSON.stringify(term)}, pageSize: 10) { items { name url_key url_suffix price_range { minimum_price { final_price { value } } } } } }`;
    const started = Date.now();
    const res = await safeFetch(`https://${host}/graphql`, {
      method: 'POST',
      headers: { ...HTML_HEADERS, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql }),
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    if (isBlocked(res.status)) throw new BlockedError(res.status);
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        data?: {
          products?: {
            items?: Array<{
              name?: string;
              url_key?: string;
              url_suffix?: string;
              price_range?: { minimum_price?: { final_price?: { value?: number } } };
            }>;
          };
        };
        errors?: Array<{ message?: string }>;
      } | null;
      const items = json?.data?.products?.items ?? [];
      for (const it of items) {
        const price = Number(it.price_range?.minimum_price?.final_price?.value ?? 0);
        if (it.name && price > 0) {
          samples.push({
            name: it.name,
            price,
            url: absUrl(host, `/${it.url_key ?? ''}${it.url_suffix ?? '.html'}`),
          });
        }
      }
      checks.push({
        label: 'Magento GraphQL (/graphql)',
        level: samples.length > 0 ? 'ok' : 'warn',
        detail: json?.errors?.[0]?.message
          ? `Erro GraphQL: ${json.errors[0].message}`
          : `${items.length} item(ns), ${samples.length} com nome e preço (${Date.now() - started} ms)`,
      });
    } else {
      checks.push({
        label: 'Magento GraphQL (/graphql)',
        level: 'warn',
        detail: `HTTP ${res.status}`,
      });
    }
  } catch (e) {
    if (e instanceof BlockedError) return blockedResult(e, checks, url);
    checks.push({
      label: 'Magento GraphQL (/graphql)',
      level: 'warn',
      detail: e instanceof Error ? e.message : 'Falha de conexão',
    });
  }
  if (samples.length > 0) {
    return finalize(
      checks,
      samples.slice(0, 5),
      url,
      `Magento GraphQL retornou ${samples.length} produto(s) válidos`
    );
  }

  // 2) catalogsearch HTML
  try {
    const page = await fetchPage(url);
    if (page.status !== 200) {
      checks.push({
        label: 'Página de busca',
        level: 'error',
        detail: `HTTP ${page.status} em ${path}`,
      });
      return finalize(checks, [], url, '');
    }
    const links = (page.html.match(/product-item-link/gi) ?? []).length;
    const amounts = (page.html.match(/data-price-amount="/gi) ?? []).length;
    checks.push({
      label: 'Seletor product-item-link',
      level: links > 0 ? 'ok' : 'error',
      detail: `${links} ocorrência(s)`,
    });
    checks.push({
      label: 'Seletor data-price-amount',
      level: amounts > 0 ? 'ok' : 'warn',
      detail: `${amounts} ocorrência(s)${amounts === 0 ? ' – usando fallback class="price"' : ''}`,
    });
    const blocks = page.html
      .split(/<li[^>]+class="[^"]*product-item[^"]*"|<div[^>]+class="[^"]*product-item-info[^"]*"/i)
      .slice(1);
    checks.push({
      label: 'Blocos de produto',
      level: blocks.length > 0 ? 'ok' : 'error',
      detail: `${blocks.length} bloco(s) product-item encontrados`,
    });
    for (const block of blocks) {
      const nameM =
        block.match(/class="[^"]*product-item-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i) ??
        block.match(/class="[^"]*product-name[^"]*"[^>]*>([\s\S]*?)<\/(?:a|h\d|div)>/i);
      const hrefM =
        block.match(/<a[^>]+href="([^"]+)"[^>]*class="[^"]*product-item-link/i) ??
        block.match(/href="([^"]+)"/i);
      const priceM =
        block.match(/data-price-amount="([\d.]+)"/i) ??
        block.match(/class="[^"]*price[^"]*"[^>]*>\s*(?:R\$)?\s*([\d.,]+)/i);
      if (!nameM || !priceM) continue;
      const price = priceM[1].includes(',') ? parsePrice(priceM[1]) : Number(priceM[1]);
      if (price > 0)
        samples.push({ name: stripTags(nameM[1]), price, url: absUrl(host, hrefM?.[1] ?? '') });
    }
    checks.push({
      label: 'Extração',
      level: samples.length > 0 ? 'ok' : 'error',
      detail: `${samples.length} produto(s) com nome e preço de ${blocks.length} bloco(s)`,
    });
  } catch (e) {
    if (e instanceof BlockedError) return blockedResult(e, checks, url);
    checks.push({
      label: 'Página de busca',
      level: 'error',
      detail: e instanceof Error ? e.message : 'Falha de conexão',
    });
  }
  return finalize(
    checks,
    samples.slice(0, 5),
    url,
    `Magento (HTML) extraiu ${samples.length} produto(s) válidos`
  );
}

// ── Custom HTML + regex ──────────────────────────────────────────────────
async function validateRegex(host: string, term: string, opts: ProbeOptions): Promise<ProbeResult> {
  const checks: ProbeCheck[] = [];
  const samples: ProbeSample[] = [];

  if (!opts.search_path?.trim()) {
    checks.push({
      label: 'Caminho de busca',
      level: 'error',
      detail: 'Informe o caminho de busca com {q}, ex.: /busca?q={q}',
    });
  } else if (!opts.search_path.includes('{q}')) {
    checks.push({
      label: 'Caminho de busca',
      level: 'warn',
      detail: 'O caminho não contém {q}; o termo não será enviado',
    });
  }

  const nameC = compileRegex(opts.name_regex, 'gi');
  const priceC = compileRegex(opts.price_regex, 'gi');
  const itemC = compileRegex(opts.item_regex, 'gi');
  const linkC = compileRegex(opts.link_regex, 'gi');

  const defs: Array<{
    key: string;
    label: string;
    c: RegexCompile;
    required: boolean;
    raw?: string;
  }> = [
    { key: 'name', label: 'Regex do nome', c: nameC, required: true, raw: opts.name_regex },
    { key: 'price', label: 'Regex do preço', c: priceC, required: true, raw: opts.price_regex },
    { key: 'item', label: 'Regex do bloco', c: itemC, required: false, raw: opts.item_regex },
    { key: 'link', label: 'Regex do link', c: linkC, required: false, raw: opts.link_regex },
  ];
  let syntaxFailed = false;
  for (const d of defs) {
    if (!d.raw?.trim()) {
      if (d.required) {
        checks.push({ label: d.label, level: 'error', detail: 'Não informada' });
        syntaxFailed = true;
      }
      continue;
    }
    if (d.c.error) {
      checks.push({ label: d.label, level: 'error', detail: `Sintaxe inválida: ${d.c.error}` });
      syntaxFailed = true;
    } else if (d.key !== 'item' && d.c.groups < 1) {
      checks.push({
        label: d.label,
        level: 'error',
        detail: 'Sem grupo de captura – use parênteses, ex.: class="name">([^<]+)<',
      });
      syntaxFailed = true;
    }
  }
  if (syntaxFailed || !opts.search_path?.trim()) {
    return finalize(
      checks,
      [],
      opts.search_path ? absUrl(host, opts.search_path) : `https://${host}`,
      ''
    );
  }

  const url = absUrl(host, opts.search_path.replace('{q}', encodeURIComponent(term)));
  let html = '';
  try {
    const page = await fetchPage(url);
    if (page.status !== 200) {
      checks.push({ label: 'Página de busca', level: 'error', detail: `HTTP ${page.status}` });
      return finalize(checks, [], url, '');
    }
    html = page.html;
    checks.push({
      label: 'Página de busca',
      level: 'ok',
      detail: `HTTP 200, ${Math.round(html.length / 1024)} KB (${page.ms} ms)`,
    });
  } catch (e) {
    if (e instanceof BlockedError) return blockedResult(e, checks, url);
    checks.push({
      label: 'Página de busca',
      level: 'error',
      detail: e instanceof Error ? e.message : 'Falha de conexão',
    });
    return finalize(checks, [], url, '');
  }

  const blocks = itemC.re ? (html.match(itemC.re) ?? []).slice(0, 30) : [html];
  if (itemC.re) {
    checks.push({
      label: 'Regex do bloco',
      level: blocks.length > 0 ? 'ok' : 'error',
      detail: `${blocks.length} bloco(s) de produto encontrados`,
    });
  }

  const nameFlags = new RegExp(nameC.re!.source, 'i');
  const priceFlags = new RegExp(priceC.re!.source, 'i');
  const linkFlags = linkC.re ? new RegExp(linkC.re.source, 'i') : null;

  if (!itemC.re) {
    const names = [...html.matchAll(new RegExp(nameC.re!.source, 'gi'))]
      .map((m) => stripTags(m[1] ?? ''))
      .filter(Boolean);
    const rawPrices = [...html.matchAll(new RegExp(priceC.re!.source, 'gi'))].map(
      (m) => m[1] ?? ''
    );
    const prices = rawPrices.map(parsePrice);
    const links = linkC.re
      ? [...html.matchAll(new RegExp(linkC.re.source, 'gi'))].map((m) => m[1] ?? '')
      : [];
    checks.push({
      label: 'Regex do nome',
      level: names.length > 0 ? 'ok' : 'error',
      detail:
        names.length > 0
          ? `${names.length} correspondência(s). Ex.: ${names[0].slice(0, 50)}`
          : '0 correspondências na página',
    });
    checks.push({
      label: 'Regex do preço',
      level: prices.filter((p) => p > 0).length > 0 ? 'ok' : 'error',
      detail:
        rawPrices.length === 0
          ? '0 correspondências na página'
          : `${rawPrices.length} correspondência(s), ${prices.filter((p) => p > 0).length} com valor numérico válido. Ex.: ${rawPrices[0]}`,
    });
    if (linkC.re) {
      checks.push({
        label: 'Regex do link',
        level: links.length > 0 ? 'ok' : 'warn',
        detail: `${links.length} correspondência(s)`,
      });
    }
    if (
      names.length > 0 &&
      prices.length > 0 &&
      Math.abs(names.length - prices.length) > Math.max(2, names.length * 0.3)
    ) {
      checks.push({
        label: 'Pareamento nome/preço',
        level: 'warn',
        detail: `${names.length} nomes vs ${prices.length} preços – use a regex do bloco para parear corretamente`,
      });
    }
    for (let i = 0; i < Math.min(names.length, prices.length, 30); i++) {
      if (names[i] && prices[i] > 0)
        samples.push({ name: names[i], price: prices[i], url: absUrl(host, links[i] ?? '') });
    }
  } else {
    let nameHits = 0;
    let priceHits = 0;
    for (const block of blocks) {
      const n = block.match(nameFlags);
      const p = block.match(priceFlags);
      if (n) nameHits += 1;
      if (p) priceHits += 1;
      if (!n || !p) continue;
      const price = parsePrice(p[1] ?? '');
      if (price > 0) {
        samples.push({
          name: stripTags(n[1] ?? ''),
          price,
          url: absUrl(host, linkFlags ? (block.match(linkFlags)?.[1] ?? '') : ''),
        });
      }
    }
    checks.push({
      label: 'Regex do nome',
      level: nameHits > 0 ? 'ok' : 'error',
      detail: `Casou em ${nameHits} de ${blocks.length} bloco(s)`,
    });
    checks.push({
      label: 'Regex do preço',
      level: priceHits > 0 ? 'ok' : 'error',
      detail: `Casou em ${priceHits} de ${blocks.length} bloco(s)`,
    });
  }

  checks.push({
    label: 'Extração',
    level: samples.length > 0 ? 'ok' : 'error',
    detail: `${samples.length} produto(s) com nome e preço válidos`,
  });
  return finalize(
    checks,
    samples.slice(0, 5),
    url,
    `Regex extraiu ${samples.length} produto(s) válidos`
  );
}

// ── Pão de Açúcar / GPA ──────────────────────────────────────────────────
async function validateGpa(host: string, term: string, opts: ProbeOptions): Promise<ProbeResult> {
  const checks: ProbeCheck[] = [];
  const samples: ProbeSample[] = [];
  const pathTpl = opts.search_path?.trim() || '/busca?terms={q}';
  const url = absUrl(host, pathTpl.replace('{q}', encodeURIComponent(term)));
  let html = '';
  try {
    const page = await fetchPage(url);
    if (page.status !== 200) {
      checks.push({ label: 'Página de busca', level: 'error', detail: `HTTP ${page.status}` });
      return finalize(checks, [], url, '');
    }
    html = page.html;
    checks.push({
      label: 'Página de busca',
      level: 'ok',
      detail: `HTTP 200, ${Math.round(html.length / 1024)} KB (${page.ms} ms)`,
    });
  } catch (e) {
    if (e instanceof BlockedError) return blockedResult(e, checks, url);
    checks.push({
      label: 'Página de busca',
      level: 'error',
      detail: e instanceof Error ? e.message : 'Falha de conexão',
    });
    return finalize(checks, [], url, '');
  }

  const nextM = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!nextM) {
    checks.push({
      label: '__NEXT_DATA__',
      level: 'warn',
      detail: 'Script não encontrado na página',
    });
  } else {
    try {
      const data = JSON.parse(nextM[1]);
      const walk = (node: unknown, depth: number): void => {
        if (!node || depth > 12 || samples.length >= 30) return;
        if (Array.isArray(node)) {
          node.forEach((n) => walk(n, depth + 1));
          return;
        }
        if (typeof node === 'object') {
          const o = node as Record<string, unknown>;
          const name =
            typeof o.name === 'string' ? o.name : typeof o.title === 'string' ? o.title : '';
          const priceRaw = o.currentPrice ?? o.price ?? o.sellingPrice ?? o.salePrice;
          const price = typeof priceRaw === 'number' ? priceRaw : Number(priceRaw ?? 0);
          if (name && Number.isFinite(price) && price > 0) {
            const slug =
              typeof o.slug === 'string' ? o.slug : typeof o.url === 'string' ? o.url : '';
            samples.push({ name, price, url: absUrl(host, slug) });
          }
          Object.values(o).forEach((v) => walk(v, depth + 1));
        }
      };
      walk(data, 0);
      checks.push({
        label: '__NEXT_DATA__',
        level: samples.length > 0 ? 'ok' : 'warn',
        detail: `JSON válido, ${samples.length} produto(s) com nome e preço`,
      });
    } catch {
      checks.push({ label: '__NEXT_DATA__', level: 'warn', detail: 'JSON inválido ou truncado' });
    }
  }

  if (samples.length === 0) {
    let ldBlocks = 0;
    for (const m of html.matchAll(
      /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
    )) {
      ldBlocks += 1;
      try {
        const json = JSON.parse(m[1]);
        const items: unknown[] = Array.isArray(json) ? json : [json];
        for (const it of items) {
          const o = it as Record<string, unknown>;
          const list = (o.itemListElement as Array<Record<string, unknown>> | undefined) ?? [];
          const products =
            o['@type'] === 'Product'
              ? [o]
              : list.map((l) => (l.item as Record<string, unknown>) ?? l);
          for (const pr of products) {
            const offers = pr.offers as Record<string, unknown> | undefined;
            const price = Number(offers?.price ?? offers?.lowPrice ?? 0);
            if (typeof pr.name === 'string' && price > 0) {
              samples.push({ name: pr.name, price, url: absUrl(host, String(pr.url ?? '')) });
            }
          }
        }
      } catch {
        /* ignore malformed block */
      }
    }
    checks.push({
      label: 'JSON-LD',
      level: samples.length > 0 ? 'ok' : ldBlocks > 0 ? 'warn' : 'error',
      detail:
        ldBlocks === 0
          ? 'Nenhum bloco application/ld+json na página'
          : `${ldBlocks} bloco(s), ${samples.length} produto(s) com nome e preço`,
    });
  }
  if (samples.length === 0) {
    checks.push({
      label: 'Extração',
      level: 'error',
      detail: 'Nenhum produto extraído de __NEXT_DATA__ nem de JSON-LD',
    });
  }
  return finalize(
    checks,
    samples.slice(0, 5),
    url,
    `GPA extraiu ${samples.length} produto(s) válidos`
  );
}

async function runProbe(
  host: string,
  scraperType: string,
  opts: ProbeOptions,
  term: string
): Promise<ProbeResult> {
  switch (scraperType) {
    case 'magento':
      return validateMagento(host, term, opts);
    case 'html_regex':
    case 'custom':
      return validateRegex(host, term, opts);
    case 'pao_de_acucar':
      return validateGpa(host, term, opts);
    case 'carrefour':
    case 'assai':
      return validateVtex(host, term, true);
    default:
      return validateVtex(host, term, false);
  }
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return NextResponse.json({ error: 'Missing Supabase configuration' }, { status: 500 });
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {
        // read-only in this route
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { data: profileRows } = await supabase.rpc('get_my_profile');
  const role = Array.isArray(profileRows) ? profileRows[0]?.role : undefined;
  if (role !== 'admin' && role !== 'master_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let body: {
    chainId?: string;
    storeUrl?: string;
    scraperType?: string;
    scraperOptions?: ProbeOptions | null;
    term?: string;
  } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  const chainId = String(body.chainId ?? '');
  const host = toHost(String(body.storeUrl ?? ''));
  if (!chainId || !host || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
    return NextResponse.json({ error: 'URL da loja inválida' }, { status: 400 });
  }
  try {
    await assertPublicHost(host);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'URL da loja inválida' },
      { status: 400 }
    );
  }
  const term =
    String(body.term ?? '')
      .trim()
      .slice(0, 60) || 'arroz';

  const started = Date.now();
  let result: ProbeResult;
  try {
    result = await runProbe(
      host,
      String(body.scraperType ?? 'vtex'),
      body.scraperOptions && typeof body.scraperOptions === 'object' ? body.scraperOptions : {},
      term
    );
  } catch (err) {
    const msg = err instanceof Error ? `Falha de conexão: ${err.message}` : 'Falha de conexão';
    result = {
      status: 'error',
      message: msg,
      checks: [{ label: 'Conexão', level: 'error', detail: msg }],
      samples: [],
    };
  }
  result.term = term;
  result.durationMs = Date.now() - started;

  const { error: updateError } = await supabase
    .from('chain_store_configs')
    .update({
      last_test_status: result.status,
      last_test_at: new Date().toISOString(),
      last_test_message: result.message.slice(0, 500),
    })
    .eq('chain_id', chainId);
  if (updateError) {
    console.error('[test-store-url] could not persist test result:', updateError.message);
  }

  return NextResponse.json(result);
}
