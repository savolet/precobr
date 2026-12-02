'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import RoleGuard from '@/components/RoleGuard';
import {
  Rocket,
  Database,
  CheckSquare,
  Square,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Terminal,
  Globe,
  Container,
  Key,
  AlertTriangle,
  Info,
  ShieldCheck,
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';

interface ChecklistItem {
  id: string;
  label: string;
  note?: string;
}

interface Section {
  id: string;
  title: string;
  icon: React.ReactNode;
  color: string;
}

const ENV_VARS = [
  {
    key: 'NEXT_PUBLIC_SUPABASE_URL',
    desc: 'URL do projeto Supabase (Project Settings → API)',
    required: true,
  },
  {
    key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    desc: 'Chave anon pública do Supabase (Project Settings → API)',
    required: true,
  },
  {
    key: 'NEXT_PUBLIC_SITE_URL',
    desc: 'URL pública do deploy (ex: https://precobr.vercel.app)',
    required: true,
  },
  {
    key: 'RESEND_API_KEY',
    desc: 'Chave da API Resend para envio de e-mails de alerta',
    required: true,
  },
  {
    key: 'OPENAI_API_KEY',
    desc: 'Chave OpenAI — necessária para funcionalidades de IA',
    required: false,
  },
  { key: 'GEMINI_API_KEY', desc: 'Chave Google Gemini — alternativa ao OpenAI', required: false },
  {
    key: 'ANTHROPIC_API_KEY',
    desc: 'Chave Anthropic Claude — alternativa ao OpenAI',
    required: false,
  },
  { key: 'PERPLEXITY_API_KEY', desc: 'Chave Perplexity — busca com IA', required: false },
  {
    key: 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
    desc: 'Chave pública Stripe — se pagamentos estiverem ativos',
    required: false,
  },
  {
    key: 'NEXT_PUBLIC_GA_MEASUREMENT_ID',
    desc: 'ID do Google Analytics 4 (ex: G-XXXXXXXXXX)',
    required: false,
  },
  { key: 'NEXT_PUBLIC_ADSENSE_ID', desc: 'ID do Google AdSense', required: false },
  {
    key: 'SEFAZ_AL_APP_TOKEN',
    desc: 'Token de acesso à API SEFAZ-AL para varredura de preços',
    required: false,
  },
];

const FIRST_RUN_CHECKLIST: ChecklistItem[] = [
  {
    id: 'c1',
    label: 'Variáveis de ambiente configuradas no painel do host',
    note: 'Vercel → Settings → Environment Variables',
  },
  {
    id: 'c2',
    label: 'Migrations do Supabase aplicadas (supabase db push)',
    note: 'Todas as migrations em supabase/migrations/',
  },
  {
    id: 'c3',
    label: 'Edge Functions publicadas (supabase functions deploy)',
    note: 'send-price-alert-email e weekly-price-scan',
  },
  {
    id: 'c4',
    label: 'Usuário admin criado via Supabase Auth',
    note: 'Authentication → Users → Add user',
  },
  {
    id: 'c5',
    label: 'Role "admin" atribuída ao usuário na tabela user_profiles',
    note: 'Table Editor → user_profiles → editar role',
  },
  {
    id: 'c6',
    label: 'Domínio personalizado configurado (opcional)',
    note: 'Vercel → Domains ou DNS do Docker host',
  },
  {
    id: 'c7',
    label: 'NEXT_PUBLIC_SITE_URL atualizado com a URL final',
    note: 'Necessário para OAuth callbacks e e-mails',
  },
  {
    id: 'c8',
    label: 'Redirect URLs configuradas no Supabase Auth',
    note: 'Authentication → URL Configuration → Redirect URLs',
  },
  {
    id: 'c9',
    label: 'Cron job de varredura semanal ativo',
    note: 'Supabase → Database → Extensions → pg_cron',
  },
  {
    id: 'c10',
    label: 'Teste de login com conta admin realizado com sucesso',
    note: 'Verificar redirecionamento e permissões',
  },
  {
    id: 'c11',
    label: 'Teste de envio de e-mail de alerta realizado',
    note: 'Alertas de Preço → disparar alerta de teste',
  },
  {
    id: 'c12',
    label: 'Backup inicial do banco configurado',
    note: 'Supabase → Database → Backups (plano Pro)',
  },
];

const sections: Section[] = [
  { id: 'env', title: 'Variáveis de Ambiente', icon: <Key size={16} />, color: 'text-amber-400' },
  {
    id: 'supabase',
    title: 'Configuração Supabase',
    icon: <Database size={16} />,
    color: 'text-emerald-400',
  },
  { id: 'vercel', title: 'Deploy no Vercel', icon: <Globe size={16} />, color: 'text-blue-400' },
  {
    id: 'docker',
    title: 'Deploy com Docker',
    icon: <Container size={16} />,
    color: 'text-purple-400',
  },
  {
    id: 'checklist',
    title: 'Checklist Pós-Deploy',
    icon: <CheckSquare size={16} />,
    color: 'text-rose-400',
  },
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={handleCopy}
      className="p-1.5 rounded hover:bg-white/10 transition-colors text-muted-foreground hover:text-foreground"
      title="Copiar"
    >
      {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
    </button>
  );
}

function CodeBlock({ code, language = 'bash' }: { code: string; language?: string }) {
  return (
    <div className="relative rounded-lg bg-[#0d1117] border border-white/10 overflow-hidden mt-3">
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-white/5">
        <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">
          {language}
        </span>
        <CopyButton text={code} />
      </div>
      <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed whitespace-pre-wrap">
        {code}
      </pre>
    </div>
  );
}

function SectionCard({
  id,
  title,
  icon,
  color,
  children,
}: {
  id: string;
  title: string;
  icon: React.ReactNode;
  color: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div id={id} className="rounded-xl border border-border bg-card overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className={color}>{icon}</span>
          <span className="font-semibold text-sm text-foreground">{title}</span>
        </div>
        {open ? (
          <ChevronDown size={15} className="text-muted-foreground" />
        ) : (
          <ChevronRight size={15} className="text-muted-foreground" />
        )}
      </button>
      {open && <div className="px-5 pb-5 pt-1">{children}</div>}
    </div>
  );
}

function InfoBox({ type, children }: { type: 'info' | 'warning'; children: React.ReactNode }) {
  const styles =
    type === 'info'
      ? 'bg-blue-500/10 border-blue-500/30 text-blue-300'
      : 'bg-amber-500/10 border-amber-500/30 text-amber-300';
  const Icon = type === 'info' ? Info : AlertTriangle;
  return (
    <div className={`flex gap-3 p-3 rounded-lg border text-xs mt-3 ${styles}`}>
      <Icon size={14} className="flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

export default function DeployGuidePage() {
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const toggleCheck = (id: string) => setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  const checkedCount = Object.values(checked).filter(Boolean).length;

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <AppLayout>
      <RoleGuard minRole="admin">
        <div className="min-h-screen bg-background">
          {/* Header */}
          <div className="border-b border-border bg-card px-6 py-5">
            <div className="max-w-4xl mx-auto flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Rocket size={20} className="text-primary" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-foreground">Guia de Deploy — PrecoBR</h1>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Instruções passo a passo para colocar o PrecoBR em produção. Acesso restrito a
                  administradores.
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                <ShieldCheck size={14} className="text-accent" />
                <span className="text-xs text-accent font-medium">Admin Only</span>
              </div>
            </div>
          </div>

          <div className="max-w-4xl mx-auto px-6 py-6 flex gap-6">
            {/* TOC Sidebar */}
            <nav className="hidden lg:flex flex-col gap-1 w-48 flex-shrink-0 sticky top-6 self-start">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2 px-2">
                Seções
              </p>
              {sections.map((s) => (
                <button
                  key={s.id}
                  onClick={() => scrollTo(s.id)}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors text-left"
                >
                  <span className={s.color}>{s.icon}</span>
                  {s.title}
                </button>
              ))}
            </nav>

            {/* Main Content */}
            <div className="flex-1 flex flex-col gap-4 min-w-0">
              {/* ENV VARS */}
              <SectionCard
                id="env"
                title="Variáveis de Ambiente"
                icon={<Key size={16} />}
                color="text-amber-400"
              >
                <p className="text-xs text-muted-foreground mb-4">
                  Configure todas as variáveis abaixo no painel do seu host antes do primeiro
                  deploy. As marcadas como{' '}
                  <span className="text-rose-400 font-medium">obrigatórias</span> são necessárias
                  para o funcionamento básico.
                </p>
                <div className="flex flex-col gap-2">
                  {ENV_VARS.map((v) => (
                    <div
                      key={v.key}
                      className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 border border-border"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <code className="text-xs font-mono text-primary">{v.key}</code>
                          {v.required ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/20 font-medium">
                              obrigatório
                            </span>
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                              opcional
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">{v.desc}</p>
                      </div>
                      <CopyButton text={v.key} />
                    </div>
                  ))}
                </div>
                <InfoBox type="info">
                  No Vercel, acesse <strong>Settings → Environment Variables</strong> e adicione
                  cada variável. Para Docker, use um arquivo <code>.env</code> na raiz do projeto ou
                  passe via <code>--env-file</code>.
                </InfoBox>
              </SectionCard>

              {/* SUPABASE */}
              <SectionCard
                id="supabase"
                title="Configuração Supabase"
                icon={<Database size={16} />}
                color="text-emerald-400"
              >
                <div className="flex flex-col gap-5">
                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      1. Criar projeto no Supabase
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Acesse{' '}
                      <a
                        href="https://supabase.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        supabase.com
                      </a>
                      , crie um novo projeto e anote a <strong>Project URL</strong> e a{' '}
                      <strong>anon key</strong> em <em>Project Settings → API</em>.
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      2. Instalar o CLI do Supabase
                    </h3>
                    <CodeBlock code={`npm install -g supabase\nsupabase login`} />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      3. Vincular ao projeto remoto
                    </h3>
                    <CodeBlock code={`supabase link --project-ref SEU_PROJECT_REF`} />
                    <p className="text-[11px] text-muted-foreground mt-2">
                      O <code>PROJECT_REF</code> está na URL do dashboard:{' '}
                      <code>
                        supabase.com/dashboard/project/<strong>SEU_PROJECT_REF</strong>
                      </code>
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      4. Aplicar todas as migrations
                    </h3>
                    <CodeBlock code={`supabase db push`} />
                    <p className="text-[11px] text-muted-foreground mt-2">
                      Isso aplica todos os arquivos em <code>supabase/migrations/</code> em ordem
                      cronológica.
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      5. Publicar Edge Functions
                    </h3>
                    <CodeBlock
                      code={`supabase functions deploy send-price-alert-email\nsupabase functions deploy weekly-price-scan`}
                    />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      6. Configurar Redirect URLs (Auth)
                    </h3>
                    <p className="text-xs text-muted-foreground mb-2">
                      Em <em>Authentication → URL Configuration</em>, adicione:
                    </p>
                    <CodeBlock
                      code={`https://SEU_DOMINIO.com/**\nhttps://SEU_DOMINIO.com/login\nhttps://SEU_DOMINIO.com/recuperar-senha`}
                      language="text"
                    />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      7. Criar usuário admin inicial
                    </h3>
                    <p className="text-xs text-muted-foreground mb-2">
                      No painel Supabase, vá em <em>Authentication → Users → Add user</em>. Depois,
                      no <em>Table Editor → user_profiles</em>, defina <code>role = 'admin'</code>{' '}
                      para esse usuário.
                    </p>
                    <InfoBox type="warning">
                      Sem um usuário com role <code>admin</code>, nenhuma conta terá acesso às telas
                      administrativas do PrecoBR.
                    </InfoBox>
                  </div>
                </div>
              </SectionCard>

              {/* VERCEL */}
              <SectionCard
                id="vercel"
                title="Deploy no Vercel"
                icon={<Globe size={16} />}
                color="text-blue-400"
              >
                <div className="flex flex-col gap-5">
                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      1. Importar repositório
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Acesse{' '}
                      <a
                        href="https://vercel.com/new"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        vercel.com/new
                      </a>
                      , conecte seu GitHub/GitLab e importe o repositório do PrecoBR.
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      2. Configurar variáveis de ambiente
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Em <em>Settings → Environment Variables</em>, adicione todas as variáveis
                      listadas na seção anterior. Selecione os ambientes <strong>Production</strong>
                      , <strong>Preview</strong> e <strong>Development</strong> conforme necessário.
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      3. Configurações de build
                    </h3>
                    <CodeBlock
                      code={`Framework Preset: Next.js\nBuild Command: npm run build\nOutput Directory: .next\nInstall Command: npm install`}
                      language="text"
                    />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">4. Deploy</h3>
                    <p className="text-xs text-muted-foreground mb-2">
                      Clique em <strong>Deploy</strong>. O Vercel fará o build automaticamente.
                      Deploys futuros ocorrem a cada push na branch principal.
                    </p>
                    <CodeBlock code={`# Deploy manual via CLI\nnpx vercel --prod`} />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      5. Domínio personalizado (opcional)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Em <em>Settings → Domains</em>, adicione seu domínio e configure os registros
                      DNS conforme indicado pelo Vercel. Atualize <code>NEXT_PUBLIC_SITE_URL</code>{' '}
                      com o novo domínio.
                    </p>
                  </div>

                  <InfoBox type="info">
                    O Vercel oferece SSL automático, CDN global e rollback com um clique — é a opção
                    recomendada para a maioria dos deploys do PrecoBR.
                  </InfoBox>
                </div>
              </SectionCard>

              {/* DOCKER */}
              <SectionCard
                id="docker"
                title="Deploy com Docker"
                icon={<Container size={16} />}
                color="text-purple-400"
              >
                <div className="flex flex-col gap-5">
                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      1. Criar arquivo .env de produção
                    </h3>
                    <CodeBlock
                      code={`cp .env.example .env.production\n# Edite .env.production com os valores reais`}
                    />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      2. Dockerfile recomendado
                    </h3>
                    <CodeBlock
                      code={`FROM node:20-alpine AS base

# Instalar dependências
FROM base AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

# Build
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Runner
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000
CMD ["node", "server.js"]`}
                      language="dockerfile"
                    />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      3. Build e execução
                    </h3>
                    <CodeBlock
                      code={`# Build da imagem\ndocker build -t precobr:latest .\n\n# Executar com arquivo .env\ndocker run -d \\\n  --name precobr \\\n  -p 3000:3000 \\\n  --env-file .env.production \\\n  precobr:latest`}
                    />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      4. Docker Compose (recomendado)
                    </h3>
                    <CodeBlock
                      code={`version: '3.8'\nservices:\n  precobr:\n    build: .\n    ports:\n      - "3000:3000"\n    env_file:\n      - .env.production\n    restart: unless-stopped`}
                      language="yaml"
                    />
                    <CodeBlock code={`docker compose up -d`} />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-foreground mb-1">
                      5. Habilitar output standalone no Next.js
                    </h3>
                    <p className="text-xs text-muted-foreground mb-2">
                      Adicione ao <code>next.config.mjs</code>:
                    </p>
                    <CodeBlock code={`output: 'standalone'`} language="js" />
                  </div>

                  <InfoBox type="warning">
                    Para Docker, certifique-se de que o servidor tem acesso à internet para se
                    comunicar com o Supabase e as APIs externas. Configure um proxy reverso
                    (Nginx/Caddy) para SSL.
                  </InfoBox>
                </div>
              </SectionCard>

              {/* CHECKLIST */}
              <SectionCard
                id="checklist"
                title="Checklist Pós-Deploy"
                icon={<CheckSquare size={16} />}
                color="text-rose-400"
              >
                <div className="flex items-center justify-between mb-4">
                  <p className="text-xs text-muted-foreground">Marque cada item após verificar.</p>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-24 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                        style={{ width: `${(checkedCount / FIRST_RUN_CHECKLIST.length) * 100}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground font-mono">
                      {checkedCount}/{FIRST_RUN_CHECKLIST.length}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  {FIRST_RUN_CHECKLIST.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => toggleCheck(item.id)}
                      className={`flex items-start gap-3 p-3 rounded-lg border text-left transition-colors ${
                        checked[item.id]
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-muted/20 border-border hover:bg-muted/40'
                      }`}
                    >
                      {checked[item.id] ? (
                        <CheckSquare size={15} className="text-emerald-400 flex-shrink-0 mt-0.5" />
                      ) : (
                        <Square size={15} className="text-muted-foreground flex-shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-medium ${checked[item.id] ? 'text-emerald-300 line-through' : 'text-foreground'}`}
                        >
                          {item.label}
                        </p>
                        {item.note && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">{item.note}</p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
                {checkedCount === FIRST_RUN_CHECKLIST.length && (
                  <div className="mt-4 flex items-center gap-3 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                    <Rocket size={16} className="text-emerald-400 flex-shrink-0" />
                    <p className="text-xs text-emerald-300 font-medium">
                      Todos os itens verificados — PrecoBR está pronto para produção! 🚀
                    </p>
                  </div>
                )}
              </SectionCard>

              {/* Quick Reference */}
              <div className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Terminal size={15} className="text-muted-foreground" />
                  <h3 className="text-xs font-semibold text-foreground">Comandos Rápidos</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { label: 'Instalar dependências', cmd: 'npm install' },
                    { label: 'Build de produção', cmd: 'npm run build' },
                    { label: 'Iniciar em produção', cmd: 'npm start' },
                    { label: 'Aplicar migrations', cmd: 'supabase db push' },
                    { label: 'Deploy Edge Functions', cmd: 'supabase functions deploy --all' },
                    { label: 'Verificar status Supabase', cmd: 'supabase status' },
                  ].map(({ label, cmd }) => (
                    <div
                      key={cmd}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0d1117] border border-white/10"
                    >
                      <div>
                        <p className="text-[10px] text-muted-foreground">{label}</p>
                        <code className="text-xs font-mono text-slate-300">{cmd}</code>
                      </div>
                      <CopyButton text={cmd} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </RoleGuard>
    </AppLayout>
  );
}
