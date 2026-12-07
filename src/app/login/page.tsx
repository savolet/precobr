'use client';

import React, { useState, useEffect } from 'react';
import { errorMessage } from '@/lib/errors';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import AppLogo from '@/components/ui/AppLogo';
import { fetchSubscriptionGateStatus } from '@/lib/services/dbService';

export default function LoginPage() {
  const router = useRouter();
  const {
    signIn,
    signInWithGoogle,
    signInWithMicrosoft,
    signInWithLinkedIn,
    signInWithFacebook,
    session,
    loading,
    role,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [microsoftLoading, setMicrosoftLoading] = useState(false);
  const [linkedinLoading, setLinkedinLoading] = useState(false);
  const [facebookLoading, setFacebookLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptingSubscribers, setAcceptingSubscribers] = useState<boolean | null>(null);

  const anyLoading =
    submitting || googleLoading || microsoftLoading || linkedinLoading || facebookLoading;

  useEffect(() => {
    if (!loading && session) {
      // Role-based redirect after login
      if (role === 'master_admin' || role === 'admin') {
        router.replace('/admin/gerenciar');
      } else {
        router.replace('/');
      }
    }
  }, [session, loading, role, router]);

  useEffect(() => {
    fetchSubscriptionGateStatus().then((open) => setAcceptingSubscribers(open));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'oauth_error') {
      const desc = params.get('error_description');
      setError(
        desc
          ? `Falha no login social: ${desc}`
          : 'Não foi possível concluir o login social. Tente novamente.'
      );
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Por favor, preencha o e-mail e a senha.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (err: unknown) {
      const msg = errorMessage(err, '');
      if (msg.includes('Invalid login credentials') || msg.includes('invalid_credentials')) {
        setError('E-mail ou senha incorretos. Verifique seus dados e tente novamente.');
      } else if (msg.includes('Email not confirmed')) {
        setError('Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.');
      } else if (msg.includes('Too many requests')) {
        setError('Muitas tentativas. Aguarde alguns minutos e tente novamente.');
      } else {
        setError(msg || 'Erro ao fazer login. Tente novamente.');
      }
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Erro ao entrar com Google. Tente novamente.'));
      setGoogleLoading(false);
    }
  };

  const handleMicrosoftSignIn = async () => {
    setError('');
    setMicrosoftLoading(true);
    try {
      await signInWithMicrosoft();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Erro ao entrar com Microsoft. Tente novamente.'));
      setMicrosoftLoading(false);
    }
  };

  const handleLinkedInSignIn = async () => {
    setError('');
    setLinkedinLoading(true);
    try {
      await signInWithLinkedIn();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Erro ao entrar com LinkedIn. Tente novamente.'));
      setLinkedinLoading(false);
    }
  };

  const handleFacebookSignIn = async () => {
    setError('');
    setFacebookLoading(true);
    try {
      await signInWithFacebook();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Erro ao entrar com Facebook. Tente novamente.'));
      setFacebookLoading(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Carregando"
        className="min-h-screen flex items-center justify-center bg-background"
      >
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-background">
      {/* ── Left panel — brand ── */}
      <div
        className="hidden lg:flex lg:w-[52%] xl:w-[56%] flex-col justify-between p-12 relative overflow-hidden"
        style={{ background: 'linear-gradient(145deg, #0a3560 0%, #0F4C81 45%, #1a6bb5 100%)' }}
      >
        {/* Decorative circles */}
        <div
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-10"
          style={{ background: 'radial-gradient(circle, #F59E0B 0%, transparent 70%)' }}
        />
        <div
          className="absolute bottom-0 -left-16 w-72 h-72 rounded-full opacity-10"
          style={{ background: 'radial-gradient(circle, #60a5fa 0%, transparent 70%)' }}
        />
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full opacity-5"
          style={{ background: 'radial-gradient(circle, #ffffff 0%, transparent 65%)' }}
        />

        {/* Logo */}
        <div className="relative z-10">
          <AppLogo className="h-10 w-auto brightness-0 invert" />
        </div>

        {/* Center content */}
        <div className="relative z-10 space-y-8">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-blue-300 mb-3">
              Inteligência de Preços
            </p>
            <h1 className="text-4xl xl:text-5xl font-bold text-white leading-tight">
              Monitore preços
              <br />
              <span className="text-amber-400">em tempo real</span>
              <br />
              no varejo BR
            </h1>
          </div>

          <p className="text-blue-200 text-base leading-relaxed max-w-sm">
            Rastreie variações, detecte anomalias e tome decisões com dados precisos de redes
            supermercadistas em todo o Brasil.
          </p>

          {/* Stats row */}
          <div className="flex gap-8">
            <div>
              <p className="text-2xl font-bold text-white tabular-nums">12+</p>
              <p className="text-xs text-blue-300 mt-0.5">Redes monitoradas</p>
            </div>
            <div className="w-px bg-white/10" />
            <div>
              <p className="text-2xl font-bold text-white tabular-nums">50k+</p>
              <p className="text-xs text-blue-300 mt-0.5">Preços por semana</p>
            </div>
            <div className="w-px bg-white/10" />
            <div>
              <p className="text-2xl font-bold text-white tabular-nums">AL</p>
              <p className="text-xs text-blue-300 mt-0.5">Cobertura regional</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="relative z-10">
          <p className="text-xs text-blue-400">
            © {new Date().getFullYear()} PrecoBR — Todos os direitos reservados
          </p>
        </div>
      </div>

      {/* ── Right panel — form ── */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 lg:px-16 xl:px-24">
        {/* Mobile logo */}
        <div className="lg:hidden mb-8">
          <AppLogo className="h-9 w-auto" />
        </div>

        <div className="w-full max-w-[400px]">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-foreground">Entrar na conta</h2>
            <p className="text-sm text-muted-foreground mt-1.5">
              Acesse o painel de inteligência de preços
            </p>
          </div>

          {/* Social buttons — 2×2 grid */}
          <div className="grid grid-cols-2 gap-2.5 mb-5">
            {/* Google */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={anyLoading}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-sm font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {googleLoading ? (
                <div className="w-4 h-4 border-2 border-foreground/20 border-t-foreground/60 rounded-full animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
              )}
              <span className="truncate">Google</span>
            </button>

            {/* Microsoft */}
            <button
              type="button"
              onClick={handleMicrosoftSignIn}
              disabled={anyLoading}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-sm font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {microsoftLoading ? (
                <div className="w-4 h-4 border-2 border-foreground/20 border-t-foreground/60 rounded-full animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path d="M11.4 0H0v11.4h11.4V0z" fill="#F25022" />
                  <path d="M24 0H12.6v11.4H24V0z" fill="#7FBA00" />
                  <path d="M11.4 12.6H0V24h11.4V12.6z" fill="#00A4EF" />
                  <path d="M24 12.6H12.6V24H24V12.6z" fill="#FFB900" />
                </svg>
              )}
              <span className="truncate">Microsoft</span>
            </button>

            {/* LinkedIn */}
            <button
              type="button"
              onClick={handleLinkedInSignIn}
              disabled={anyLoading}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-sm font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {linkedinLoading ? (
                <div className="w-4 h-4 border-2 border-foreground/20 border-t-foreground/60 rounded-full animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="#0A66C2">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                </svg>
              )}
              <span className="truncate">LinkedIn</span>
            </button>

            {/* Facebook */}
            <button
              type="button"
              onClick={handleFacebookSignIn}
              disabled={anyLoading}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-sm font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              {facebookLoading ? (
                <div className="w-4 h-4 border-2 border-foreground/20 border-t-foreground/60 rounded-full animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="#1877F2">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
              )}
              <span className="truncate">Facebook</span>
            </button>
          </div>

          {/* Divider */}
          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs text-muted-foreground font-medium">
              ou continue com e-mail
            </span>
            <div className="flex-1 h-px bg-border" />
          </div>

          {/* Email/password form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* Email */}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-foreground mb-1.5">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                disabled={anyLoading}
                className="w-full px-4 py-2.5 rounded-xl border border-border bg-card text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all duration-150 disabled:opacity-50"
              />
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-foreground">
                  Senha
                </label>
                <a
                  href="/recuperar-senha"
                  className="text-xs text-primary hover:text-primary/80 font-medium transition-colors"
                >
                  Esqueceu a senha?
                </a>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={anyLoading}
                  className="w-full px-4 py-2.5 pr-11 rounded-xl border border-border bg-card text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all duration-150 disabled:opacity-50"
                />
                <button
                  aria-pressed={showPassword}
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  ) : (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Error message */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-4 w-4 mt-0.5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>{error}</span>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={anyLoading}
              className="w-full py-2.5 px-4 rounded-xl font-semibold text-sm text-primary-foreground transition-all duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              style={{ background: 'linear-gradient(135deg, #0F4C81 0%, #1a6bb5 100%)' }}
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Entrando...
                </>
              ) : (
                'Entrar'
              )}
            </button>
          </form>

          {/* Registration status notice */}
          {acceptingSubscribers !== null && (
            <div
              className={`mt-5 p-3.5 rounded-xl border text-sm text-center ${
                acceptingSubscribers
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-muted border-border text-muted-foreground'
              }`}
            >
              {acceptingSubscribers ? (
                <>
                  <span className="font-semibold">Cadastros abertos.</span> Entre em contato com o
                  administrador para criar sua conta.
                </>
              ) : (
                <>
                  <span className="font-semibold">Cadastros encerrados.</span> No momento não
                  estamos aceitando novos assinantes.
                </>
              )}
            </div>
          )}

          {/* Mobile footer */}
          <p className="lg:hidden text-center text-xs text-muted-foreground mt-8">
            © {new Date().getFullYear()} PrecoBR — Todos os direitos reservados
          </p>
        </div>
      </div>
    </div>
  );
}
