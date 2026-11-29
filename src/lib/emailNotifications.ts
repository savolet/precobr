import { createClient } from '@/lib/supabase/client';

export interface PriceAlertEmailPayload {
  type: 'price_alert' | 'threshold_breach';
  recipientEmail: string;
  recipientName?: string;
  productName: string;
  chainName?: string;
  oldPrice: number;
  newPrice: number;
  changePct: number;
  thresholdValue: number;
  thresholdType: 'pct' | 'brl';
}

export async function sendPriceAlertEmail(payload: PriceAlertEmailPayload): Promise<boolean> {
  try {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke('send-price-alert-email', {
      body: payload,
    });
    if (error) {
      console.error('sendPriceAlertEmail error:', error.message);
      return false;
    }
    return data?.success === true;
  } catch (e) {
    console.error('sendPriceAlertEmail exception:', (e as Error).message);
    return false;
  }
}

/**
 * Notify all admin users about a threshold breach.
 * Fetches admin emails from user_profiles and sends one email per admin.
 */
export async function notifyAdminsOfThresholdBreach(params: {
  productName: string;
  chainName?: string;
  oldPrice: number;
  newPrice: number;
  changePct: number;
  thresholdValue: number;
  thresholdType: 'pct' | 'brl';
}): Promise<void> {
  try {
    const supabase = createClient();
    const { data: admins } = await supabase
      .from('user_profiles')
      .select('email, full_name')
      .in('role', ['admin', 'analyst'])
      .eq('is_active', true);

    if (!admins || admins.length === 0) return;

    await Promise.allSettled(
      admins.map((admin) =>
        sendPriceAlertEmail({
          type: 'threshold_breach',
          recipientEmail: admin.email,
          recipientName: admin.full_name || undefined,
          ...params,
        })
      )
    );
  } catch (e) {
    console.error('notifyAdminsOfThresholdBreach error:', (e as Error).message);
  }
}
