/**
 * PostgREST returns at most 1000 rows per request, so `.limit(5000)` silently truncates.
 * `fetchAllRows` pages through a query with `.range()` until the table (or `maxRows`) is exhausted.
 *
 * Usage:
 *   const rows = await fetchAllRows<Row>((from, to) =>
 *     supabase.from('chain_prices').select('chain_id, price').eq('in_stock', true).order('id').range(from, to)
 *   );
 * The builder MUST include a deterministic `.order(...)` so pages do not overlap.
 */
export const PAGE_SIZE = 1000;

interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

export async function fetchAllRows<T>(
  buildPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  maxRows = 100_000
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE_SIZE) {
    const { data, error } = await buildPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    out.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return out;
}

/**
 * Same as fetchAllRows but returns the `{ data, error }` shape used by supabase-js, so call sites that
 * already branch on `error` keep working after switching from a single (truncated) request.
 */
export async function fetchAllRowsResult<T>(
  buildPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  maxRows = 100_000
): Promise<{ data: T[] | null; error: { message: string; code?: string } | null }> {
  try {
    return { data: await fetchAllRows<T>(buildPage, maxRows), error: null };
  } catch (e) {
    return { data: null, error: { message: (e as Error).message } };
  }
}
