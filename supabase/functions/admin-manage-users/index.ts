// @ts-ignore: Deno is available in Supabase Edge Function runtime
declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response>) => void;
  env: { get: (key: string) => string | undefined };
};

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Verify the calling user is authenticated and is an admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Create a client with the caller's token to verify their identity
    const callerClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user: callerUser }, error: callerError } = await callerClient.auth.getUser();
    if (callerError || !callerUser) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Caller must be admin or master_admin (has_min_role reads the DB role; the old check accepted ONLY 'admin',
    // which locked the Master Admin out once the last plain admin was removed).
    const { data: isAdmin, error: roleError } = await callerClient.rpc('has_min_role', { min_role: 'admin' });
    if (roleError || isAdmin !== true) {
      return new Response(JSON.stringify({ error: 'Forbidden: admin role required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: isMaster } = await callerClient.rpc('has_min_role', { min_role: 'master_admin' });
    const callerIsMaster = isMaster === true;
    const jsonError = (message: string, status: number) =>
      new Response(JSON.stringify({ error: message }), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    // Use service role client for admin operations
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const body = await req.json();
    const { action } = body;

    if (action === 'createUser') {
      const { email, password, fullName } = body;
      const ALLOWED_ROLES = ['viewer', 'analyst', 'admin', 'master_admin'];
      const role: string = ALLOWED_ROLES.includes(body.role) ? body.role : 'viewer';
      // Only the Master Admin may create admin / master_admin accounts.
      if ((role === 'admin' || role === 'master_admin') && !callerIsMaster) {
        return jsonError('Forbidden: apenas o Master Admin pode criar administradores', 403);
      }

      if (!email || !password) {
        return new Response(JSON.stringify({ error: 'Email and password are required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return jsonError('E-mail inválido', 400);
      }
      if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
        return jsonError('A senha deve ter entre 8 e 72 caracteres', 400);
      }

      // Create auth user
      const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName || '',
        },
      });

      if (createError) {
        return new Response(JSON.stringify({ error: createError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Upsert user_profile (trigger may have already created it)
      if (newUser?.user) {
        await adminClient.from('user_profiles').upsert({
          id: newUser.user.id,
          email,
          full_name: fullName || '',
          role,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'id' });
      }

      // Trusted audit trail (written with the service role, so the caller cannot forge or skip it).
      await adminClient.from('audit_logs').insert({
        user_id: callerUser.id,
        user_email: callerUser.email ?? null,
        action: 'user_created',
        entity_type: 'user',
        entity_id: newUser?.user?.id ?? null,
        details: { role, created_email_domain: String(email).split('@')[1] ?? null },
      });

      return new Response(JSON.stringify({ success: true, userId: newUser?.user?.id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'deleteUser') {
      const { userId } = body;

      if (!userId) {
        return new Response(JSON.stringify({ error: 'userId is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Prevent self-deletion
      if (userId === callerUser.id) {
        return new Response(JSON.stringify({ error: 'Cannot delete your own account' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Look at the target first: protects privileged accounts and the scanner service user.
      const { data: target } = await adminClient
        .from('user_profiles')
        .select('role, email')
        .eq('id', userId)
        .maybeSingle();
      const scanEmail = (Deno.env.get('SCAN_USER_EMAIL') ?? '').toLowerCase();
      if (target?.email && scanEmail && String(target.email).toLowerCase() === scanEmail) {
        return jsonError('Esta é a conta de serviço das varreduras (SCAN_USER_EMAIL) e não pode ser excluída', 400);
      }
      if ((target?.role === 'admin' || target?.role === 'master_admin') && !callerIsMaster) {
        return jsonError('Forbidden: apenas o Master Admin pode excluir administradores', 403);
      }
      if (target?.role === 'master_admin') {
        const { count } = await adminClient
          .from('user_profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'master_admin');
        if ((count ?? 0) <= 1) {
          return jsonError('Não é possível excluir o último Master Admin', 400);
        }
      }

      // Delete from auth.users (cascades to user_profiles via FK)
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);

      if (deleteError) {
        return new Response(JSON.stringify({ error: deleteError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Also remove from user_profiles explicitly (in case cascade didn't fire)
      await adminClient.from('user_profiles').delete().eq('id', userId);

      await adminClient.from('audit_logs').insert({
        user_id: callerUser.id,
        user_email: callerUser.email ?? null,
        action: 'user_deleted',
        entity_type: 'user',
        entity_id: userId,
        details: { deleted_role: target?.role ?? null },
      });

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
