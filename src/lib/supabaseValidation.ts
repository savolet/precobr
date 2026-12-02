// ── Supabase Response Validation & Recovery UI ───────────────────────────────
// Centralised helpers for validating Supabase query results and rendering
// consistent recovery UI when the API fails or returns incomplete data.

export type SupabaseErrorKind =
  | 'network' // fetch failed / no connection
  | 'schema' // table/column does not exist
  | 'auth' // 401 / 403
  | 'empty' // query succeeded but returned no rows
  | 'incomplete' // rows returned but required fields are null/missing
  | 'unknown';

export interface ValidationResult<T> {
  ok: boolean;
  data: T | null;
  kind: SupabaseErrorKind | null;
  message: string | null;
}

// ── Error classification ──────────────────────────────────────────────────────

/** Classify a Supabase PostgREST error object into a SupabaseErrorKind */
export function classifyError(error: unknown): SupabaseErrorKind {
  if (!error || typeof error !== 'object') return 'unknown';
  const e = error as { code?: string; message?: string; status?: number };

  if (e.status === 401 || e.status === 403) return 'auth';

  if (e.code) {
    const cls = e.code.substring(0, 2);
    if (cls === '42' || cls === '08') return 'schema';
  }

  if (e.message) {
    if (/network|fetch|failed to fetch|connection refused/i.test(e.message)) return 'network';
    if (
      /relation.*does not exist|column.*does not exist|function.*does not exist|syntax error/i.test(
        e.message
      )
    )
      return 'schema';
    if (/jwt|auth|unauthorized|forbidden/i.test(e.message)) return 'auth';
  }

  return 'unknown';
}

/** Human-readable error messages in pt-BR */
export function errorMessage(kind: SupabaseErrorKind): string {
  switch (kind) {
    case 'network':
      return 'Falha de conexão. Verifique sua internet e tente novamente.';
    case 'schema':
      return 'Estrutura do banco de dados desatualizada. Contate o administrador.';
    case 'auth':
      return 'Sessão expirada ou sem permissão. Faça login novamente.';
    case 'empty':
      return 'Nenhum dado disponível no momento.';
    case 'incomplete':
      return 'Dados retornados estão incompletos.';
    default:
      return 'Erro inesperado ao carregar dados.';
  }
}

// ── Generic validator ─────────────────────────────────────────────────────────

/**
 * Validate any Supabase query result.
 * @param data   - rows returned by Supabase
 * @param error  - error object from Supabase (null if none)
 * @param requiredFields - field names that must be non-null in at least one row
 * @param emptyMessage   - custom message when data is empty
 */
export function validateSupabaseResponse<T extends Record<string, unknown>>(
  data: T[] | null,
  error: unknown,
  requiredFields: (keyof T)[] = [],
  emptyMessage?: string
): ValidationResult<T[]> {
  if (error) {
    const kind = classifyError(error);
    return { ok: false, data: null, kind, message: errorMessage(kind) };
  }
  if (!data || data.length === 0) {
    return {
      ok: false,
      data: null,
      kind: 'empty',
      message: emptyMessage ?? 'Nenhum dado disponível no momento.',
    };
  }
  if (requiredFields.length > 0) {
    const hasValidRow = data.some((row) =>
      requiredFields.every((f) => row[f] !== null && row[f] !== undefined)
    );
    if (!hasValidRow) {
      return {
        ok: false,
        data: null,
        kind: 'incomplete',
        message: 'Dados retornados estão incompletos (campos obrigatórios ausentes).',
      };
    }
  }
  return { ok: true, data, kind: null, message: null };
}

/** Validate inflation metrics — requires inflacao and week_date */
export function validateInflationData(
  data: Array<{ inflacao?: unknown; week_date?: unknown }> | null,
  error: unknown
): ValidationResult<Array<{ inflacao?: unknown; week_date?: unknown }>> {
  if (error) {
    const kind = classifyError(error);
    return { ok: false, data: null, kind, message: errorMessage(kind) };
  }
  if (!data || data.length === 0) {
    return {
      ok: false,
      data: null,
      kind: 'empty',
      message:
        'Nenhuma métrica de inflação disponível. Execute uma varredura para popular os dados.',
    };
  }
  const hasValidRows = data.some(
    (r) => r.inflacao !== null && r.inflacao !== undefined && r.week_date
  );
  if (!hasValidRows) {
    return {
      ok: false,
      data: null,
      kind: 'incomplete',
      message: 'Métricas de inflação retornadas sem valores válidos.',
    };
  }
  return { ok: true, data, kind: null, message: null };
}

/** Validate chain data — requires at least id and name */
export function validateChainData(
  data: Array<{ id?: unknown; name?: unknown }> | null,
  error: unknown
): ValidationResult<Array<{ id?: unknown; name?: unknown }>> {
  if (error) {
    const kind = classifyError(error);
    return { ok: false, data: null, kind, message: errorMessage(kind) };
  }
  if (!data || data.length === 0) {
    return {
      ok: false,
      data: null,
      kind: 'empty',
      message: 'Nenhuma rede de supermercado encontrada.',
    };
  }
  return { ok: true, data, kind: null, message: null };
}

/** Validate price rows — requires at least one row with a numeric price */
export function validatePriceData(
  data: Array<{ price?: unknown; avg_price?: unknown }> | null,
  error: unknown
): ValidationResult<Array<{ price?: unknown; avg_price?: unknown }>> {
  if (error) {
    const kind = classifyError(error);
    return { ok: false, data: null, kind, message: errorMessage(kind) };
  }
  if (!data || data.length === 0) {
    return {
      ok: false,
      data: null,
      kind: 'empty',
      message: 'Nenhum dado de preço disponível. Execute uma varredura para popular os dados.',
    };
  }
  const hasPrice = data.some(
    (r) =>
      (r.price !== null && r.price !== undefined && Number(r.price) > 0) ||
      (r.avg_price !== null && r.avg_price !== undefined && Number(r.avg_price) > 0)
  );
  if (!hasPrice) {
    return {
      ok: false,
      data: null,
      kind: 'incomplete',
      message: 'Preços retornados são todos nulos ou zero.',
    };
  }
  return { ok: true, data, kind: null, message: null };
}
