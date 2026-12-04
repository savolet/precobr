import React from 'react';
import { AlertTriangle, FlaskConical } from 'lucide-react';

/**
 * Honest banner for screens whose data is not (or no longer) live.
 *  - tone "demo":  the numbers are illustrative / were loaded once by a migration and nothing updates them;
 *  - tone "stale": the data comes from a real generator that has stopped producing (shows how old it is).
 */
interface DataNoticeProps {
  tone: 'demo' | 'stale' | 'partial';
  title: string;
  children: React.ReactNode;
}

export default function DataNotice({ tone, title, children }: DataNoticeProps) {
  const Icon = tone === 'demo' ? FlaskConical : AlertTriangle;
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3"
    >
      <Icon size={18} className="text-warning flex-shrink-0 mt-0.5" aria-hidden="true" />
      <div className="text-sm leading-relaxed">
        <p className="font-semibold text-foreground">{title}</p>
        <p className="text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

/** Whole days between an ISO timestamp and now (null when the date is missing or invalid). */
export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

export const STALE_AFTER_DAYS = 7;
