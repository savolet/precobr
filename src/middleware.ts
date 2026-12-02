import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const ADMIN_ROUTES = ['/admin', '/painel-fornecedores'];

function isAdminRoute(pathname: string): boolean {
  return ADMIN_ROUTES.some((route) => pathname === route || pathname.startsWith(route + '/'));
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
              sameSite: 'lax',
              secure: true,
            });
          });
        },
      },
    }
  );

  // A redirect is a brand new response: copy the cookies Supabase just refreshed onto it,
  // otherwise the rotated tokens are lost and the session churns.
  const redirectTo = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  // getUser() validates the token with the Auth server (getSession() only decodes the cookie, which can be forged).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Not authenticated → redirect to login
  if (!user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return redirectTo(loginUrl);
  }

  // The database row is the source of truth for the role (revoking it in user_profiles must be enough).
  let profileRow: { role?: string; is_active?: boolean } | undefined;
  try {
    const { data: rpcData } = await supabase.rpc('get_my_profile');
    if (Array.isArray(rpcData) && rpcData.length > 0) profileRow = rpcData[0];
  } catch {
    // fall back to the direct read below
  }

  if (!profileRow) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .maybeSingle();
    if (profile) profileRow = profile;
  }

  // Only when there is NO profile row at all do we look at app_metadata (written by the server).
  // user_metadata is editable by the user and must never grant a role.
  const effectiveRole = profileRow ? profileRow.role : (user.app_metadata?.role ?? 'viewer');
  const isActive = profileRow ? profileRow.is_active !== false : true;

  const isAllowed = isActive && (effectiveRole === 'admin' || effectiveRole === 'master_admin');

  if (!isAllowed) {
    // Redirect unauthorized (or deactivated) users to the dashboard
    return redirectTo(new URL('/', request.url));
  }

  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/painel-fornecedores', '/painel-fornecedores/:path*'],
};
