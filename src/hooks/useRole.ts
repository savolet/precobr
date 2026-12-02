'use client';

import { useAuth, AppRole } from '@/contexts/AuthContext';

/**
 * useRole — convenience hook for role-based checks
 */
export function useRole() {
  const {
    role,
    region,
    isViewer,
    isAnalyst,
    isAdmin,
    isMasterAdmin,
    canManageAlerts,
    canManageUsers,
    canExport,
    canTriggerScan,
    profile,
  } = useAuth();

  const hasRole = (required: AppRole): boolean => {
    if (!role) return false;
    const levels: AppRole[] = ['viewer', 'analyst', 'admin', 'master_admin'];
    return levels.indexOf(role) >= levels.indexOf(required);
  };

  return {
    role,
    region,
    profile,
    isViewer,
    isAnalyst,
    isAdmin,
    isMasterAdmin,
    canManageAlerts,
    canManageUsers,
    canExport,
    canTriggerScan,
    hasRole,
  };
}
