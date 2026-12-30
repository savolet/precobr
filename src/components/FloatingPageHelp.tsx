'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import PageHelp from './PageHelp';

/** Páginas que não usam AppLayout (sem barra superior): a ajuda fica flutuante no canto. */
const WITHOUT_APP_LAYOUT = [
  '/login',
  '/recuperar-senha',
  '/cancelar-email',
  '/curso',
  '/tendencias-publicas',
  '/metodologia',
];

export default function FloatingPageHelp() {
  const pathname = usePathname();
  if (!pathname || !WITHOUT_APP_LAYOUT.includes(pathname.replace(/\/+$/, '') || '/')) return null;
  return <PageHelp floating />;
}
