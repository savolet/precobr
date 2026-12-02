'use client';

import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import type { Session, User, AuthResponse, AuthTokenResponsePassword } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

export type AppRole = 'viewer' | 'analyst' | 'admin' | 'master_admin';

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_active: boolean;
  region: string | null;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  profile: UserProfile | null;
  role: AppRole | null;
  region: string | null;
  isViewer: boolean;
  isAnalyst: boolean;
  isAdmin: boolean;
  isMasterAdmin: boolean;
  canManageAlerts: boolean;
  canManageUsers: boolean;
  canExport: boolean;
  canTriggerScan: boolean;
  signUp: (
    email: string,
    password: string,
    metadata?: { fullName?: string; avatarUrl?: string }
  ) => Promise<AuthResponse['data']>;
  signIn: (email: string, password: string) => Promise<AuthTokenResponsePassword['data']>;
  signInWithGoogle: () => Promise<void>;
  signInWithGitHub: () => Promise<void>;
  signInWithMicrosoft: () => Promise<void>;
  signInWithLinkedIn: () => Promise<void>;
  signInWithDiscord: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithFacebook: () => Promise<void>;
  signOut: () => Promise<void>;
  getCurrentUser: () => Promise<User | null>;
  isEmailVerified: () => boolean;
  getUserProfile: () => Promise<UserProfile | null>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({} as AuthContextValue);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  // Use a stable client reference — createClient() is already memoized
  const supabase = useMemo(() => createClient(), []);

  /**
   * Derive the best available role for a user.
   * Priority: user_profiles.role (always trusted if profile exists) > session JWT metadata > 'viewer'
   */
  const _resolveRole = (profileData: UserProfile | null, sessionData: Session | null): AppRole => {
    // If profile row exists, always trust its role — this is the admin-controlled source of truth
    if (profileData?.role) {
      return profileData.role;
    }
    // No profile row — fall back to session JWT metadata
    // Only app_metadata (server-written); user_metadata is user-editable and must not grant a role.
    const metaRole = sessionData?.user?.app_metadata?.role;
    if (metaRole === 'admin' || metaRole === 'analyst' || metaRole === 'master_admin') {
      return metaRole as AppRole;
    }
    return 'viewer';
  };

  const fetchProfile = useCallback(
    async (userId: string, currentSession?: Session | null) => {
      const validRoles: AppRole[] = ['viewer', 'analyst', 'admin', 'master_admin'];
      const rank = (r: unknown): number => {
        const idx = validRoles.indexOf(r as AppRole);
        return idx;
      };
      const pickHighest = (...candidates: unknown[]): AppRole => {
        let best: AppRole = 'viewer';
        for (const c of candidates) {
          if (rank(c) > rank(best)) best = c as AppRole;
        }
        return best;
      };

      try {
        const sessionUser = currentSession?.user;

        // Source 1: SECURITY DEFINER RPC
        let rpcRow: Partial<UserProfile> | null = null;
        try {
          const { data, error } = await supabase.rpc('get_my_profile');
          if (!error && data && data.length > 0) rpcRow = data[0];
          else if (error) console.warn('[AuthContext] get_my_profile RPC error:', error.message);
        } catch (e) {
          console.warn('[AuthContext] get_my_profile RPC threw:', e);
        }

        // Source 2: direct table read (works when RLS allows own-row select)
        let tableRow: Partial<UserProfile> | null = null;
        try {
          const { data } = await supabase
            .from('user_profiles')
            .select('id, email, full_name, role, is_active, region')
            .eq('id', userId)
            .maybeSingle();
          if (data) tableRow = data;
        } catch (e) {
          console.warn('[AuthContext] user_profiles direct read failed:', e);
        }

        // Source 3: JWT / auth metadata
        // Only app_metadata (server-written); user_metadata is user-editable and must not grant a role.
        // (raw_app_meta_data is a database column, never a field of the client-side user object.)
        const metaRole = sessionUser?.app_metadata?.role;

        const base = rpcRow ?? tableRow;
        const finalRole = pickHighest(rpcRow?.role, tableRow?.role, metaRole);

        if (!base && !sessionUser) return;

        setProfile({
          id: base?.id ?? userId,
          email: base?.email ?? sessionUser?.email ?? '',
          full_name:
            base?.full_name ?? sessionUser?.user_metadata?.full_name ?? sessionUser?.email ?? '',
          role: finalRole,
          is_active: base?.is_active ?? true,
          region: base?.region ?? null,
        });

        // Self-heal: the auth metadata says a higher role than the DB row -> sync the DB
        const dbRole = rpcRow?.role ?? tableRow?.role;
        if (base && rank(finalRole) > rank(dbRole) && rank(metaRole) === rank(finalRole)) {
          try {
            await supabase.rpc('sync_my_role_from_metadata');
          } catch {
            // best effort only
          }
        }
      } catch (err) {
        console.warn('[AuthContext] fetchProfile unexpected error:', err);
      }
    },
    [supabase]
  );

  useEffect(() => {
    // getSession sets the initial session state.
    // If a session already exists (e.g. returning from OAuth callback),
    // we set loading=false here so AppLayout never sees loading=false + session=null.
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id, session).finally(() => setLoading(false));
      }
      // If no session, leave loading=true — onAuthStateChange will resolve it.
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id, session).finally(() => setLoading(false));
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [fetchProfile, supabase.auth]);

  const role: AppRole | null = profile?.role ?? null;
  const region: string | null = profile?.region ?? null;
  const isViewer =
    role === 'viewer' || role === 'analyst' || role === 'admin' || role === 'master_admin';
  const isAnalyst = role === 'analyst' || role === 'admin' || role === 'master_admin';
  const isAdmin = role === 'admin' || role === 'master_admin';
  const isMasterAdmin = role === 'master_admin';
  const canManageAlerts = isAnalyst;
  const canManageUsers = isAdmin;
  const canExport = isAnalyst;
  const canTriggerScan = isMasterAdmin;

  const signUp = async (
    email: string,
    password: string,
    metadata: { fullName?: string; avatarUrl?: string } = {}
  ) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: metadata?.fullName || '',
          avatar_url: metadata?.avatarUrl || '',
          // Never send a client-chosen role: new accounts are always viewers (roles are server-managed).
        },
        emailRedirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
    return data;
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  // The PKCE code verifier is stored per-origin when the OAuth flow starts, so the
  // callback MUST return to the same origin that initiated the login. A hardcoded
  // production URL breaks login from localhost / www / preview hosts with
  // "both auth code and code verifier should be non-empty".
  const oauthCallbackUrl = () => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://precobr.com.br';
    return `${origin}/auth/callback`;
  };

  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
  };

  const signInWithGitHub = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: {
        redirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
  };

  const signInWithMicrosoft = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'azure',
      options: {
        redirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
  };

  const signInWithLinkedIn = async () => {
    // Use the current origin so the PKCE code verifier (stored per-origin)
    // is available when the provider redirects back to /auth/callback.
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://precobr.com.br';
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'linkedin_oidc',
      options: {
        redirectTo: `${origin}/auth/callback`,
        scopes: 'openid profile email',
        skipBrowserRedirect: true,
      },
    });
    if (error) throw error;
    if (!data?.url) throw new Error('Não foi possível iniciar o login com LinkedIn.');

    // Pre-flight: Supabase answers misconfiguration with raw JSON, which the browser
    // would display as a pretty-printed page. Detect it first and show a friendly error.
    try {
      const res = await fetch('/api/oauth-preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: data.url }),
      });
      const result = await res.json();
      if (!result?.ok) {
        throw new Error(result?.message || 'Falha ao iniciar o login com LinkedIn.');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message) throw err;
      throw new Error('Falha ao iniciar o login com LinkedIn.');
    }

    window.location.href = data.url;
  };

  const signInWithDiscord = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: {
        redirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
  };

  const signInWithApple = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'apple',
      options: {
        redirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
  };

  const signInWithFacebook = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'facebook',
      options: {
        redirectTo: oauthCallbackUrl(),
      },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setProfile(null);
  };

  const getCurrentUser = async () => {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  };

  const isEmailVerified = () => user?.email_confirmed_at !== null;

  const getUserProfile = async (): Promise<UserProfile | null> => {
    if (!user) return null;
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .single();
    if (error) throw error;
    return data as UserProfile;
  };

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id, session);
  };

  const value = useMemo(
    () => ({
      user,
      session,
      loading,
      profile,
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
      signUp,
      signIn,
      signInWithGoogle,
      signInWithGitHub,
      signInWithMicrosoft,
      signInWithLinkedIn,
      signInWithDiscord,
      signInWithApple,
      signInWithFacebook,
      signOut,
      getCurrentUser,
      isEmailVerified,
      getUserProfile,
      refreshProfile,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, session, loading, profile, role, region]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
