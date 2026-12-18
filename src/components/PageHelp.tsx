'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HelpCircle } from 'lucide-react';
import { getPageHelp, PUBLIC_HELP_PATHS } from '@/lib/pageHelp';
import { ROLE_LABELS, accessFor } from '@/lib/routeAccess';

/**
 * Caixa "o que é esta página": abre ao passar o mouse, ao focar com o teclado ou ao clicar (toque).
 * O texto vem de src/lib/pageHelp.ts; "quem pode abrir" vem de routeAccess.ts (a mesma fonte do menu).
 */
export default function PageHelp({ floating = false }: { floating?: boolean }) {
  const pathname = usePathname();
  const help = getPageHelp(pathname);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  if (!help || !pathname) return null;
  const access = accessFor(pathname);
  const who = PUBLIC_HELP_PATHS.includes(pathname)
    ? 'Qualquer pessoa, sem login'
    : access
      ? `${ROLE_LABELS[access.minRole]} e perfis acima`
      : 'Qualquer usuário logado';

  return (
    <div
      ref={boxRef}
      className={floating ? 'fixed right-4 top-3 z-50' : 'relative'}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label="O que é esta página"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 focus:outline-none focus:ring-2 focus:ring-primary/50"
      >
        <HelpCircle size={24} strokeWidth={2.25} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          role="tooltip"
          className="absolute right-0 top-full z-50 mt-2 w-96 max-w-[90vw] rounded-lg border border-border bg-card p-4 text-left shadow-lg"
        >
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            O que é esta página
          </p>
          <p className="text-base leading-snug text-foreground">{help.purpose}</p>
          {help.notes && help.notes.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
              {help.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Quem pode abrir:</span> {who}
          </p>
          <Link
            href="/manual-operacional"
            className="mt-2 inline-block text-sm text-primary hover:underline"
          >
            Ver no manual operacional →
          </Link>
        </div>
      )}
    </div>
  );
}
