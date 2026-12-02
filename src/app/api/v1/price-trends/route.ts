import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get('limit') || '35'), 100);

    const supabase = await createClient();

    const { data, error } = await supabase
      .from('inflation_metrics')
      .select('week_date, week_label, inflacao, ipca, produtos')
      .order('week_date', { ascending: true })
      .limit(limit);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const latest = data && data.length > 0 ? data[data.length - 1] : null;
    const summary = latest
      ? {
          latest_week: latest.week_date,
          latest_inflacao: latest.inflacao,
          latest_ipca: latest.ipca,
          weeks_tracked: data.length,
        }
      : null;

    return NextResponse.json(
      {
        data,
        summary,
        meta: { total: data?.length ?? 0, limit },
      },
      {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200',
        },
      }
    );
  } catch (_e: unknown) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
