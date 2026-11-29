import React, { Suspense } from 'react';
import AppLayout from '@/components/AppLayout';
import DashboardClient from './components/DashboardClient';
import DashboardHeaderServer from './components/DashboardHeaderServer';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  return (
    <AppLayout>
      <DashboardClient
        headerSubtitle={
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground mt-1">
                Carregando redes...
              </p>
            }
          >
            <DashboardHeaderServer />
          </Suspense>
        }
      />
    </AppLayout>
  );
}