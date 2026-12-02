'use client';

import React from 'react';
import InflationTrendChartInner from './InflationTrendChartInner';

export default function InflationTrendChart({ refreshKey }: { refreshKey?: number }) {
  return <InflationTrendChartInner key={`inflation-${refreshKey ?? 0}`} refreshKey={refreshKey} />;
}
