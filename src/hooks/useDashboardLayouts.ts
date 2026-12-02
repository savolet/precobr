'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchLayouts,
  saveLayout,
  deleteLayout,
  setDefaultLayout,
  DEFAULT_LAYOUT_CONFIG,
  type DashboardLayout,
  type DashboardLayoutConfig,
} from '@/lib/services/dashboardLayoutService';

/**
 * Picks the best layout for the current user based on role+region isolation.
 * Priority:
 *  1. Layout whose role AND region both match the user's profile
 *  2. Layout whose role matches (any region)
 *  3. Layout whose region matches (any role)
 *  4. The user's default layout
 *  5. The first layout
 */
function pickBestLayout(
  layouts: DashboardLayout[],
  userRole: string | null,
  userRegion: string | null
): DashboardLayout | null {
  if (!layouts.length) return null;

  // 1. Exact role + region match
  if (userRole && userRegion) {
    const exact = layouts.find(
      (l) => l.role === userRole && l.region === userRegion
    );
    if (exact) return exact;
  }

  // 2. Role match only
  if (userRole) {
    const roleMatch = layouts.find((l) => l.role === userRole);
    if (roleMatch) return roleMatch;
  }

  // 3. Region match only
  if (userRegion) {
    const regionMatch = layouts.find((l) => l.region === userRegion);
    if (regionMatch) return regionMatch;
  }

  // 4. Default layout
  const defaultLayout = layouts.find((l) => l.isDefault);
  if (defaultLayout) return defaultLayout;

  // 5. First layout
  return layouts[0];
}

export function useDashboardLayouts() {
  const { user, role, region } = useAuth();
  const [layouts, setLayouts] = useState<DashboardLayout[]>([]);
  const [activeLayout, setActiveLayout] = useState<DashboardLayout | null>(null);
  const [loading, setLoading] = useState(false);

  const loadLayouts = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await fetchLayouts(user.id);
      setLayouts(data);
      // Auto-select best layout for user's role+region
      const best = pickBestLayout(data, role, region);
      setActiveLayout(best);
    } catch (err) {
      // Without this, a failed fetch left `loading` stuck at true forever.
      console.error('[useDashboardLayouts] failed to load layouts:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, role, region]);

  useEffect(() => {
    loadLayouts();
  }, [loadLayouts]);

  const handleSaveLayout = useCallback(
    async (
      name: string,
      config: DashboardLayoutConfig,
      layoutRole: string | null,
      layoutRegion: string | null,
      layoutId?: string
    ) => {
      if (!user?.id) return null;
      const saved = await saveLayout(user.id, name, config, layoutRole, layoutRegion, layoutId);
      if (saved) {
        await loadLayouts();
        setActiveLayout(saved);
      }
      return saved;
    },
    [user?.id, loadLayouts]
  );

  const handleDeleteLayout = useCallback(
    async (layoutId: string) => {
      if (!user?.id) return;
      const ok = await deleteLayout(user.id, layoutId);
      if (ok) {
        await loadLayouts();
      }
    },
    [user?.id, loadLayouts]
  );

  const handleSetDefault = useCallback(
    async (layoutId: string) => {
      if (!user?.id) return;
      await setDefaultLayout(user.id, layoutId);
      await loadLayouts();
    },
    [user?.id, loadLayouts]
  );

  const handleSwitchLayout = useCallback((layout: DashboardLayout) => {
    setActiveLayout(layout);
  }, []);

  const activeConfig: DashboardLayoutConfig = activeLayout?.config ?? DEFAULT_LAYOUT_CONFIG;

  return {
    layouts,
    activeLayout,
    activeConfig,
    loading,
    saveLayout: handleSaveLayout,
    deleteLayout: handleDeleteLayout,
    setDefault: handleSetDefault,
    switchLayout: handleSwitchLayout,
    reload: loadLayouts,
  };
}
