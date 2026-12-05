'use client';

import { createClient } from '@/lib/supabase/client';

export interface DashboardLayoutConfig {
  visibleKpis: string[];
  visibleCharts: string[];
  visibleWidgets: string[];
}

export interface DashboardLayout {
  id: string;
  userId: string;
  name: string;
  isDefault: boolean;
  config: DashboardLayoutConfig;
  role: string | null;
  region: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_LAYOUT_CONFIG: DashboardLayoutConfig = {
  visibleKpis: ['kpi-media', 'kpi-semanal', 'kpi-mensal', 'kpi-anual', 'kpi-novos', 'kpi-cadeias'],
  visibleCharts: ['inflation-trend', 'chain-price-index'],
  visibleWidgets: ['top-movers', 'chain-scan-status'],
};

interface DashboardLayoutRow {
  id: string;
  user_id: string;
  name: string;
  is_default: boolean;
  config: unknown;
  role?: string | null;
  region?: string | null;
  created_at: string;
  updated_at: string;
}

function rowToLayout(row: DashboardLayoutRow): DashboardLayout {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    isDefault: row.is_default,
    config: row.config as DashboardLayoutConfig,
    role: row.role ?? null,
    region: row.region ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchLayouts(userId: string): Promise<DashboardLayout[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('dashboard_layouts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.info('fetchLayouts error:', error.message);
    return [];
  }
  return (data ?? []).map(rowToLayout);
}

export async function saveLayout(
  userId: string,
  name: string,
  config: DashboardLayoutConfig,
  role: string | null,
  region: string | null,
  layoutId?: string
): Promise<DashboardLayout | null> {
  const supabase = createClient();

  if (layoutId) {
    const { data, error } = await supabase
      .from('dashboard_layouts')
      .update({ name, config, role: role || null, region: region || null })
      .eq('id', layoutId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) {
      console.info('saveLayout update error:', error.message);
      return null;
    }
    return rowToLayout(data);
  }

  const { data, error } = await supabase
    .from('dashboard_layouts')
    .insert({
      user_id: userId,
      name,
      config,
      is_default: false,
      role: role || null,
      region: region || null,
    })
    .select()
    .single();
  if (error) {
    console.info('saveLayout insert error:', error.message);
    return null;
  }
  return rowToLayout(data);
}

export async function deleteLayout(userId: string, layoutId: string): Promise<boolean> {
  const supabase = createClient();
  const { error } = await supabase
    .from('dashboard_layouts')
    .delete()
    .eq('id', layoutId)
    .eq('user_id', userId);
  if (error) {
    console.info('deleteLayout error:', error.message);
    return false;
  }
  return true;
}

export async function setDefaultLayout(userId: string, layoutId: string): Promise<boolean> {
  const supabase = createClient();
  // Clear existing default
  await supabase
    .from('dashboard_layouts')
    .update({ is_default: false })
    .eq('user_id', userId)
    .eq('is_default', true);

  const { error } = await supabase
    .from('dashboard_layouts')
    .update({ is_default: true })
    .eq('id', layoutId)
    .eq('user_id', userId);

  if (error) {
    console.info('setDefaultLayout error:', error.message);
    return false;
  }
  return true;
}
