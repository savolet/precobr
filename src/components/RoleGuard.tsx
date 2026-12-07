'use client';

import React from 'react';
import { useAuth, AppRole } from '@/contexts/AuthContext';
import { ShieldOff } from 'lucide-react';

interface RoleGuardProps {
  /** Minimum role required to see children */
  minRole?: AppRole;
  /** Exact role(s) allowed */
  allowedRoles?: AppRole[];
  /** Custom fallback UI; defaults to an access-denied card */
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

const ROLE_LEVELS: Record<AppRole, number> = {
  viewer: 0,
  analyst: 1,
  admin: 2,
  master_admin: 3,
};

export default function RoleGuard({ minRole, allowedRoles, fallback, children }: RoleGuardProps) {
  const { role, loading } = useAuth();

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="flex items-center justify-center p-8"
      >
        <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  let allowed = false;
  if (role) {
    if (allowedRoles) {
      allowed = allowedRoles.includes(role);
    } else if (minRole) {
      allowed = ROLE_LEVELS[role] >= ROLE_LEVELS[minRole];
    } else {
      allowed = true;
    }
  }

  if (!allowed) {
    if (fallback !== undefined) return <>{fallback}</>;
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
        <div className="w-12 h-12 rounded-full bg-danger/10 flex items-center justify-center">
          <ShieldOff size={22} className="text-danger" />
        </div>
        <p className="text-sm font-semibold text-foreground">Acesso Restrito</p>
        <p className="text-xs text-muted-foreground max-w-xs">
          Você não tem permissão para acessar esta funcionalidade.
          {minRole && ` Nível mínimo necessário: ${minRole}.`}
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
