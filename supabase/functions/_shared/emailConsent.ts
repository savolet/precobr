// Regras comuns dos e-mails de relatório: só com pedido do usuário, cancelável por link sem login, e só se houver dado.
// Sem APIs do Deno: também é importado pelos testes (node) e espelhado na rota do Next.
export const SITE = 'https://precobr.com.br';

export function isUuid(s: unknown): s is string {
  return (
    typeof s === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
  );
}

/** Página com botão de confirmação (um clique de robô de e-mail não cancela por engano). */
export const unsubscribePageUrl = (token: string) =>
  `${SITE}/cancelar-email?t=${encodeURIComponent(token)}`;
/** Endpoint de cancelamento em um clique (RFC 8058): o cliente de e-mail faz POST aqui. */
export const unsubscribePostUrl = (token: string) =>
  `${SITE}/api/email/unsubscribe?t=${encodeURIComponent(token)}`;

export function listUnsubscribeHeaders(token: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubscribePostUrl(token)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

const LABEL: Record<'weekly' | 'monthly' | 'export' | 'alert', string> = {
  alert: 'os alertas de preço',
  weekly: 'o Resumo Semanal',
  monthly: 'o Relatório Mensal',
  export: 'este relatório agendado',
};

/** Rodapé HTML padrão: diz por que a pessoa recebe e dá o link de cancelamento. */
export function unsubscribeFooterHtml(
  kind: 'weekly' | 'monthly' | 'export' | 'alert',
  token: string
): string {
  const url = unsubscribePageUrl(token);
  return (
    `Você recebe este e-mail porque pediu ${LABEL[kind]} no PrecoBR.<br>` +
    `<a href="${url}" style="color:#6b7280;">Cancelar o recebimento</a> (um clique, sem precisar entrar na conta).`
  );
}

const LEVEL: Record<string, number> = { viewer: 1, analyst: 2, admin: 3, master_admin: 4 };
export const roleAtLeast = (role: string | null | undefined, min: string): boolean =>
  (LEVEL[role ?? ''] ?? 0) >= (LEVEL[min] ?? 99);

/** Só envia se houver conteúdo: cada contagem é de uma seção essencial; tudo zerado = nada a enviar. */
export function hasEnoughData(counts: number[]): boolean {
  return counts.some((n) => n > 0);
}
