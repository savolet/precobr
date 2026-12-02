'use client';

import { useEffect } from 'react';

function isChunkLoadError(value: unknown): boolean {
  if (!value) return false;
  const err = value as { name?: string; message?: string };
  return (
    err?.name === 'ChunkLoadError' ||
    (typeof err?.message === 'string' && /Loading chunk .* failed/i.test(err.message))
  );
}

// A chunk fails to load mostly right after a new deploy (the old file no longer exists). Swallowing the error left the
// user on a half-working page; reloading once fetches the new build. The guard avoids an endless reload loop.
function reloadOnceForNewDeploy() {
  try {
    const KEY = 'precobr-chunk-reload-at';
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable: reload anyway, once per page load is acceptable
  }
  window.location.reload();
}

export default function ChunkErrorHandler() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (isChunkLoadError(event.error) || isChunkLoadError({ message: event.message })) {
        event.preventDefault();
        event.stopImmediatePropagation();
        reloadOnceForNewDeploy();
      }
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        reloadOnceForNewDeploy();
      }
    };

    window.addEventListener('error', onError, true);
    window.addEventListener('unhandledrejection', onRejection, true);
    return () => {
      window.removeEventListener('error', onError, true);
      window.removeEventListener('unhandledrejection', onRejection, true);
    };
  }, []);

  return null;
}
