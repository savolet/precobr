'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { trackEngagement } from '@/lib/featureEngagement';

/**
 * Hook to automatically track page views when the pathname changes.
 * Also exposes a `track` helper for feature-level events.
 */
export function useEngagementTracking() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname) {
      trackEngagement(pathname, 'page_view');
    }
  }, [pathname]);

  const track = (
    feature: string,
    action: 'feature_click' | 'export' | 'filter' | 'search' = 'feature_click',
    metadata?: Record<string, string | number | boolean>
  ) => {
    trackEngagement(pathname ?? '/', action, feature, metadata);
  };

  return { track };
}
