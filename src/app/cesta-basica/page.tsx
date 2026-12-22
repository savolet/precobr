import React from 'react';
import AppLayout from '@/components/AppLayout';
import CestaBasicaHeader from './components/CestaBasicaHeader';
import CestaBasicaTable from './components/CestaBasicaTable';
import CestaBasicaInflationPanel from './components/CestaBasicaInflationPanel';
import CestaBasicaSalaryImpact from './components/CestaBasicaSalaryImpact';
import CestaBasicaNfePrices from './components/CestaBasicaNfePrices';
import CestaBasicaCoverage from './components/CestaBasicaCoverage';

export default function CestaBasicaPage() {
  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          <CestaBasicaHeader />

          {/* Inflation summary row */}
          <div className="mt-5">
            <CestaBasicaInflationPanel />
          </div>

          {/* Main price comparison table */}
          <div className="mt-5">
            <CestaBasicaTable />
          </div>

          {/* Cobertura: todas as redes habilitadas, itens com preço e motivo de cada lacuna */}
          <div className="mt-5">
            <CestaBasicaCoverage />
          </div>

          {/* Preços por kg de notas fiscais (itens que as varreduras não cobrem); some se não houver dados */}
          <div className="mt-5">
            <CestaBasicaNfePrices />
          </div>

          {/* Salary impact intelligence */}
          <div className="mt-5">
            <CestaBasicaSalaryImpact />
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
