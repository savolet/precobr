'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  Plus,
  Star,
  Trash2,
  Pencil,
  LayoutDashboard,
  Check,
  Tag,
  MapPin,
} from 'lucide-react';
import type { DashboardLayout } from '@/lib/services/dashboardLayoutService';

interface LayoutSwitcherProps {
  layouts: DashboardLayout[];
  activeLayout: DashboardLayout | null;
  onSwitch: (layout: DashboardLayout) => void;
  onNew: () => void;
  onEdit: (layout: DashboardLayout) => void;
  onDelete: (layoutId: string) => void;
  onSetDefault: (layoutId: string) => void;
}

export default function LayoutSwitcher({
  layouts,
  activeLayout,
  onSwitch,
  onNew,
  onEdit,
  onDelete,
  onSetDefault,
}: LayoutSwitcherProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-card border border-border rounded-lg text-foreground hover:bg-muted/50 transition-colors"
      >
        <LayoutDashboard size={13} className="text-primary" />
        <span className="max-w-[120px] truncate">
          {activeLayout ? activeLayout.name : 'Layout Padrão'}
        </span>
        <ChevronDown
          size={12}
          className={`text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <>
          <div
            role="presentation"
            aria-hidden="true"
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full mt-1.5 z-40 w-64 bg-card border border-border rounded-xl shadow-xl overflow-hidden">
            {/* Saved layouts */}
            {layouts.length > 0 && (
              <div className="py-1 border-b border-border">
                {layouts.map((layout) => (
                  <div
                    key={layout.id}
                    className={`flex items-center gap-1 px-3 py-2 group hover:bg-muted/40 transition-colors ${activeLayout?.id === layout.id ? 'bg-primary/5' : ''}`}
                  >
                    <button
                      className="flex-1 flex flex-col items-start gap-0.5 text-left min-w-0"
                      onClick={() => {
                        onSwitch(layout);
                        setOpen(false);
                      }}
                    >
                      <div className="flex items-center gap-2 w-full">
                        {activeLayout?.id === layout.id ? (
                          <Check size={12} className="text-primary shrink-0" />
                        ) : (
                          <span className="w-3 shrink-0" />
                        )}
                        <span className="text-xs text-foreground truncate">{layout.name}</span>
                        {layout.isDefault && (
                          <Star size={10} className="text-warning fill-warning shrink-0" />
                        )}
                      </div>
                      {(layout.role || layout.region) && (
                        <div className="flex items-center gap-2 pl-5">
                          {layout.role && (
                            <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
                              <Tag size={9} />
                              {layout.role}
                            </span>
                          )}
                          {layout.region && (
                            <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
                              <MapPin size={9} />
                              {layout.region}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        title="Definir como padrão"
                        onClick={() => onSetDefault(layout.id)}
                        className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-warning transition-colors"
                      >
                        <Star size={11} />
                      </button>
                      <button
                        title="Editar"
                        onClick={() => {
                          onEdit(layout);
                          setOpen(false);
                        }}
                        className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        title="Excluir"
                        onClick={() => onDelete(layout.id)}
                        className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* New layout */}
            <button
              onClick={() => {
                onNew();
                setOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-xs text-primary hover:bg-primary/5 transition-colors"
            >
              <Plus size={13} />
              Novo Layout
            </button>
          </div>
        </>
      )}
    </div>
  );
}
