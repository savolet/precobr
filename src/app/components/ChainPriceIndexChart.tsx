'use client';

import React from 'react';
import ChainPriceIndexChartInner from './ChainPriceIndexChartInner';

export default function ChainPriceIndexChart({
  refreshKey,
  region,
}: {
  refreshKey?: number;
  region?: string | null;
}) {
  return <ChainPriceIndexChartInner refreshKey={refreshKey} region={region} />;
}
