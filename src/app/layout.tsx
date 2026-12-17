import React from 'react';
import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import ChunkErrorHandler from '@/components/ChunkErrorHandler';
import FloatingPageHelp from '@/components/FloatingPageHelp';
import '../styles/tailwind.css';

// Inter is loaded at RUNTIME by the browser (stylesheet link below) instead of being downloaded
// at build time by the Next.js Google font loader, which made the build fail when Google Fonts was unreachable.
// The CSS variable name and the system-font fallbacks are kept, so the UI looks the same.
const FONT_STACK = "'Inter', system-ui, Arial, sans-serif";

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'PrecoBR — Inteligência de Preços para o Varejo Brasileiro',
  description:
    'Monitoramento automático de preços nas 10 maiores redes de supermercados do Brasil com rastreamento de inflação semanal, mensal e anual.',
  icons: {
    icon: [{ url: '/favicon.ico', type: 'image/x-icon' }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="pt-BR"
      style={{ '--font-plus-jakarta-sans': FONT_STACK } as React.CSSProperties}
      data-scroll-behavior="smooth"
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* App Router root layout: this <head> applies to every page, so the "single page" warning does not apply. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"
        />

        <script
          type="module"
          async
          src="https://static.rocket.new/rocket-web.js?_cfg=https%3A%2F%2Fprecobr1178back.builtwithrocket.new&_be=https%3A%2F%2Fappanalytics.rocket.new&_v=0.1.21"
        />
        <script type="module" defer src="https://static.rocket.new/rocket-shot.js?v=0.0.3" />
      </head>
      <body style={{ fontFamily: FONT_STACK }} suppressHydrationWarning>
        <ChunkErrorHandler />
        <AuthProvider>{children}</AuthProvider>
        <FloatingPageHelp />
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              fontFamily: 'var(--font-plus-jakarta-sans)',
              fontSize: '14px',
            },
          }}
        />
      </body>
    </html>
  );
}
