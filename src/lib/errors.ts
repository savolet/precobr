/** Readable message from anything that can be thrown (Error, Supabase error object, string...). */
export function errorMessage(err: unknown, fallback = 'Erro inesperado. Tente novamente.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === 'string' && m) return m;
  }
  return fallback;
}
