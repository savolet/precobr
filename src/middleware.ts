import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const ADMIN_ROUTES = ['/admin', '/painel-fornecedores'];

function isAdminRoute(pathname: string): boolean {
  return ADMIN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only guard admin routes
  if (!isAdminRoute(pathname)) {
    return NextResponse.next();
  }

  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, {
              ...options,
              sameSite: 'none',
              secure: true,
            });
          });
        },
      },
    }
  );

  // Refresh session if expired
  const {
    data: { session },
  } = await supabase.auth.getSession();

  // Not authenticated → redirect to login
  if (!session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Fetch user profile to get role (RPC bypasses RLS; direct query is a fallback)
  let role: string | undefined;
  try {
    const { data: rpcData } = await supabase.rpc('get_my_profile');
    if (Array.isArray(rpcData) && rpcData.length > 0) {
      role = rpcData[0]?.role as string | undefined;
    }
  } catch {
    // ignore and fall back
  }

  if (!role) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('role')
      .eq('id', session.user.id)
      .single();
    role = profile?.role as string | undefined;
  }

  // Fallback: only app_metadata (written by the server). user_metadata is user-editable
  // (supabase.auth.updateUser) and must never grant a role.
  const metaRole = session.user.app_metadata?.role || null;

  const effectiveRole = role && role !== 'viewer' ? role : metaRole ?? role ?? 'viewer';

  const isAllowed = effectiveRole === 'admin' || effectiveRole === 'master_admin';

  if (!isAllowed) {
    // Redirect unauthorized users to dashboard
    return NextResponse.redirect(new URL('/', request.url));
  }

  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/painel-fornecedores', '/painel-fornecedores/:path*'],
};
