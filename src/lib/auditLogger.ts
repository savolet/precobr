import { createClient } from '@/lib/supabase/client';

export type AuditAction =
  | 'threshold_created' |'threshold_updated' |'threshold_deleted' |'threshold_toggled' |'alert_acknowledged' |'alert_dismissed' |'alerts_acknowledged_bulk' |'alerts_dismissed_bulk' |'report_exported' |'chain_toggled' |'product_added' |'scan_triggered' |'scan_completed';

export type AuditEntityType =
  | 'price_threshold' |'threshold_alert' |'report' |'supermarket_chain' |'product' |'scan_run';

export interface AuditDetails {
  [key: string]: string | number | boolean | string[] | null | undefined;
}

export interface AuditLogEntry {
  action: AuditAction;
  entity_type: AuditEntityType;
  entity_id?: string | null;
  details?: AuditDetails;
}

export async function logAuditEvent(entry: AuditLogEntry): Promise<void> {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    // Fetch profile for name
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('full_name, email')
      .eq('id', user.id)
      .single();

    await supabase.from('audit_logs').insert({
      user_id: user.id,
      user_email: profile?.email ?? user.email ?? null,
      user_name: profile?.full_name ?? null,
      action: entry.action,
      entity_type: entry.entity_type,
      entity_id: entry.entity_id ?? null,
      details: entry.details ?? null,
    });
  } catch {
    // Audit logging should never break the main flow
  }
}
