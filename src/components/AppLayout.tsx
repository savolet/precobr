'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import NotificationsBell from './NotificationsBell';
import PageHelp from './PageHelp';
import ToastNotifications from './ToastNotifications';
import { useEngagementTracking } from '@/hooks/useEngagementTracking';
import { useAuth } from '@/contexts/AuthContext';

interface AppLayoutProps {
  children: React.ReactNode;
}

const PUBLIC_PATHS = ['/login', '/recuperar-senha', '/atualizar-senha'];

function EngagementTracker() {
  useEngagementTracking();
  return null;
}

export default function AppLayout({ children }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { session, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const isPublicPath = PUBLIC_PATHS.some((p) => pathname?.startsWith(p));

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!loading && !session && !isPublicPath) {
      router.replace('/login');
    }
  }, [session, loading, router, isPublicPath]);

  if (!mounted || loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-background"
        suppressHydrationWarning
      >
        <div
          className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"
          suppressHydrationWarning
        />
      </div>
    );
  }

  if (!session) {
    return null;
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Pular para o conteúdo
      </a>
      <EngagementTracker />
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="sidebar-transition flex-1 overflow-y-auto scrollbar-thin"
        style={{
          marginLeft: collapsed ? 'var(--sidebar-collapsed)' : 'var(--sidebar-width)',
        }}
      >
        {/* Top bar with notifications bell */}
        <div className="sticky top-0 z-30 flex justify-end px-6 py-2 bg-background/80 backdrop-blur-sm border-b border-border">
          <div className="flex items-center gap-2">
            <PageHelp />
            <NotificationsBell />
          </div>
        </div>
        {children}
      </main>
      <ToastNotifications />
    </div>
  );
}
