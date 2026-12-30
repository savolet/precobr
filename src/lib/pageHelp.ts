/**
 * Texto da caixa "o que é esta página" (ícone ? no topo de cada tela).
 * Regras: dizer o que a tela FAZ hoje (mesmo texto do manual operacional) e de onde vêm os números; nada de promessa.
 * Quem pode abrir NÃO é escrito aqui: vem de routeAccess.ts (fonte única), então nunca diverge do menu.
 * Teste em tests/pageHelp.test.ts: toda página de src/app tem entrada, e toda entrada tem página.
 */
export interface PageHelpEntry {
  /** o que a tela é e para que serve */
  purpose: string;
  /** como ler / o que saber (opcional) */
  notes?: string[];
  /** seção do manual operacional (âncora de texto, só para o link) */
  manual?: string;
}

export const PAGE_HELP: Record<string, PageHelpEntry> = {
  '/': {
    purpose:
      'Painel principal: resume os indicadores de preço (cesta básica, inflação semanal, mensal e anual) e os produtos que você acompanha.',
    notes: [
      'A inflação só aparece quando há histórico real suficiente; senão a tela diz "dados insuficientes" em vez de mostrar zero.',
    ],
  },
  '/busca': {
    purpose:
      'Busca de produtos no catálogo inteiro: todas as palavras, sem acento, na ordem de relevância. Abre o detalhe do produto.',
  },
  '/monitorar-produtos': {
    purpose:
      'Sua lista de produtos acompanhados, com preço atual em cada rede e alertas de preço mínimo e máximo.',
    notes: [
      'Preço atual = em estoque, lido nos últimos 14 dias. Sem isso aparece "Sem preço atual".',
      'O alerta é verificado quando você abre a tela; não há e-mail nem verificação em segundo plano.',
    ],
  },
  '/watchlist': {
    purpose: 'Foi unificada ao Monitor de Produtos; o endereço redireciona para lá.',
  },
  '/product-price-detail': {
    purpose:
      'Detalhe de um produto: histórico de preços, preço em cada rede e comparação entre redes.',
  },
  '/cesta-basica': {
    purpose:
      'Custo da cesta básica (itens do DIEESE) por rede, comparado ao salário mínimo e ao poder de compra.',
    notes: [
      'Só redes com itens suficientes em comum entram na comparação; a cobertura aparece na tela.',
      'A variação contra o mês anterior só existe quando há coleta com 25 a 35 dias de diferença.',
    ],
  },
  '/cesta-otimizada': {
    purpose: 'Sugere em qual rede comprar cada item da sua lista para o custo total ser o menor.',
  },
  '/planejador-orcamento': {
    purpose:
      'Planeja compras dentro de um orçamento: mostra o que cabe em cada rede e onde a cesta fica mais barata.',
  },
  '/minha-cesta': {
    purpose:
      'Sua cesta personalizada: escolha produtos, registre o custo mês a mês e receba aviso de variação.',
  },
  '/meus-gastos': {
    purpose:
      'Seus gastos a partir das notas fiscais que você importou, por segmento (inclui farmácia) e por ano, mais Pix e dinheiro e um mapa apurado.',
    notes: [
      'Itens que não consegui classificar aparecem em "Itens para classificar": a categoria que você escolher vale para todas as notas.',
      'Pix e dinheiro: lance à mão ou importe o extrato (PDF, OFX ou CSV, lido no seu navegador). Antes de aceitar, comparo com o mês anterior e o posterior e você decide sobre possíveis duplicatas.',
      'Categoria: escolha Supermercado, Farmácia ou Outras categorias, ou adicione uma nova em qualquer um dos três.',
      'Farmácia: por padrão todo gasto aparece como "Gasto com farmácia", sem identificar produto. Só com a sua autorização (na própria tela) os remédios e itens aparecem por categoria.',
      'O mapa apurado soma notas, Pix e dinheiro por mês, trimestre, semestre ou ano, e mostra quanto está sem categoria.',
    ],
  },
  '/importar-nfe': {
    purpose:
      'Importa notas fiscais (NF-e, NFC-e, CF-e SAT) em XML ou PDF para registrar os preços que você pagou.',
    notes: ['PDF é reconhecimento por texto e sempre exige conferência.'],
  },
  '/marcas': {
    purpose: 'Preços e participação de mercado por marca de produto.',
  },
  '/variacao-geografica': {
    purpose: 'Variação de preços por rede e categoria, com dados reais da coleta.',
  },
  '/elasticidade-precos': {
    purpose:
      'Amplitude do preço do mesmo item na mesma rede em 30, 60 ou 90 dias, e quantos dias tiveram preço coletado.',
    notes: ['Não é elasticidade-preço da demanda: o sistema não tem quantidades vendidas.'],
  },
  '/previsao-precos': {
    purpose:
      'Projeta o preço de 7 dias à frente do mesmo item (mesmo EAN) em cada rede, por uma reta de tendência.',
    notes: ['É extrapolação de tendência, não previsão de mercado.'],
  },
  '/previsao-demanda': {
    purpose: 'Calendário de feriados e espaço para previsões e correlações de demanda.',
    notes: [
      'Hoje só o calendário de feriados é real: nenhuma rotina calcula previsões nem correlações.',
    ],
  },
  '/inflacao-diaria': {
    purpose:
      'As 20 maiores altas e as 20 maiores quedas de preço do dia, atualizadas a cada varredura.',
  },
  '/inflacao-por-rede': {
    purpose:
      'Índice de preços da cesta que o PreçoBR observa em cada rede ao longo do tempo (base 100 no primeiro período).',
    notes: [
      'Não é a inflação do Brasil.',
      'Período com poucos produtos comparáveis aparece como "dados insuficientes".',
      'O primeiro período pode começar antes da primeira coleta e o último pode estar em andamento.',
    ],
  },
  '/comparacao-ibge': {
    purpose:
      'Compara o PreçoBR com o IPCA do IBGE em duas comparações independentes: variação mensal por item e cesta por estrato e trimestre.',
    notes: [
      'A variação mensal só compara itens com mapeamento confirmado por um administrador.',
      'A cesta por trimestre depende de preços de referência com fonte; sem eles mostra "sem referência".',
    ],
  },
  '/relatorios-salario': {
    purpose: 'Custo da cesta básica em múltiplos do salário mínimo, por faixa salarial.',
  },
  '/score-competitividade': {
    purpose:
      'Ranking das redes pelo preço do mesmo produto contra a média das redes (50 = na média; acima é mais barato).',
    notes: ['Só entram redes com produtos suficientes em comum; as demais ficam fora do ranking.'],
  },
  '/cobertura-atacado': {
    purpose:
      'Quais redes de atacado já têm preço coletado e como se comparam ao varejo, produto a produto.',
    notes: ['Rede sem preço coletado aparece como "dados insuficientes".'],
  },
  '/anomalias': {
    purpose:
      'Preços com mudança atípica (desvio forte e salto recente) para você revisar: descartar ou confirmar.',
    notes: ['A detecção roda todo dia às 18:30 UTC.', 'Produto arquivado não gera anomalia.'],
  },
  '/deteccao-cartel': {
    purpose:
      'Alertas de aumentos simultâneos de preço do mesmo produto em várias redes dentro de uma janela de tempo.',
  },
  '/analytics-regional': {
    purpose: 'Análise comparativa de preços por estado e região.',
  },
  '/tendencias-publicas': {
    purpose: 'Painel público de tendências de preço, com dados agregados e sem login.',
  },
  '/metodologia': {
    purpose:
      'Explica como o índice de preços é calculado e compara o método atual com o robusto. Página pública.',
  },
  '/painel-fornecedores': {
    purpose:
      'Como cada produto está precificado em cada rede (médio, menor, maior, quantas redes e variação em 7 dias), para fornecedores.',
  },
  '/crowdsourcing-precos': {
    purpose: 'Preços informados por usuários em produtos que a coleta ainda não cobre.',
  },
  '/detector-duplicados': {
    purpose: 'Encontra produtos duplicados no catálogo e permite juntá-los em um só.',
  },
  '/alertas': {
    purpose:
      'Central de Alertas: alertas de limite que dispararam, com filtros, ações em lote e exportação CSV.',
    notes: [
      'Os limites são conferidos todo dia às 18:40 UTC; só contam altas entre leituras do mesmo item.',
    ],
  },
  '/alertas-preco': {
    purpose: 'Foi unificada a Configurar Alertas; o endereço redireciona para lá.',
  },
  '/alertas-disparados': {
    purpose: 'Foi unificada à Central de Alertas; o endereço redireciona para lá.',
  },
  '/configurar-alertas': {
    purpose:
      'Cria e edita os limites de alerta por produto, por categoria ou de inflação geral, em % ou em R$.',
    notes: ['Não há envio por SMS nem e-mail; os alertas aparecem na Central de Alertas.'],
  },
  '/exportar-relatorios': {
    purpose: 'Exporta dados do sistema em CSV e JSON para Excel, Power BI ou Python.',
  },
  '/exportar-dashboard': {
    purpose: 'Exporta o painel como imagem (PNG) ou PDF.',
  },
  '/exportacao-agendada': {
    purpose: 'Agenda o envio de relatórios em CSV por e-mail, com horários e destinatários.',
  },
  '/relatorio-mensal': {
    purpose:
      'Receber relatórios por e-mail só quando você pedir: resumo semanal (ligar/desligar), relatório mensal e "Enviar agora".',
    notes: [
      'Nada é enviado sem o seu pedido, e todo e-mail traz um link para cancelar com um clique, sem entrar na conta.',
      'Sem dados suficientes, nada é enviado e a tela diz o motivo. O que você pode receber depende do seu perfil de acesso.',
    ],
  },
  '/api-publica': {
    purpose: 'Documentação e teste da API pública de preços.',
  },
  '/api-planos': {
    purpose:
      'Endpoints da API por plano de acesso (Pro e Enterprise exigem plano ativo) e como se autenticar com a chave.',
  },
  '/operacoes': {
    purpose:
      'Saúde da coleta: taxa de sucesso dos scrapers, frescor dos dados, padrões de falha e lacunas de cobertura.',
  },
  '/monitor-scan': {
    purpose: 'Varreduras em execução: progresso e status por rede.',
  },
  '/scan-timeline': {
    purpose:
      'Linha do tempo das varreduras já feitas, para comparar execuções e investigar falhas.',
  },
  '/historico-varreduras': {
    purpose:
      'Desempenho histórico das varreduras: cobertura, produtos encontrados, variações e duração, por rede.',
  },
  '/scan-triggers': {
    purpose:
      'Trilha das varreduras disparadas: quem iniciou, quando, o status e as redes afetadas.',
  },
  '/configuracao-varredura': {
    purpose:
      'Intervalo global entre varreduras, frequência por rede e limites para alertar queda na cobertura.',
  },
  '/trilha-auditoria': {
    purpose:
      'Registro de alterações de limites de preço, dispensas de alertas e exportações, com usuário e horário.',
  },
  '/admin-scan-config': {
    purpose: 'Frequência semanal das varreduras, redes-alvo e próximo agendamento.',
  },
  '/admin/users': {
    purpose:
      'Criar, editar e excluir usuários e atribuir perfis, sem precisar do painel do Supabase.',
  },
  '/admin/gerenciar': {
    purpose: 'Painel administrativo: redes, produtos manuais e agendamento de varreduras.',
  },
  '/admin/lojas-scrapers': {
    purpose:
      'Endereço da loja online e tipo de scraper de cada rede. Rede sem scraper aparece como "sem dados"; nenhum preço é simulado.',
  },
  '/admin/master-scan': {
    purpose: 'Varredura global manual (só Master Admin): disparo, fila e histórico por rede.',
  },
  '/admin/scan-monitor': {
    purpose: 'Acompanhar e controlar as varreduras por rede, com aviso em caso de falha.',
  },
  '/admin/historico-sistema': {
    purpose: 'Histórico de alterações do sistema, com data, hora e usuário.',
  },
  '/admin/system-backup': {
    purpose: 'Backups do banco de dados e regras de retenção.',
  },
  '/admin/email-templates': {
    purpose:
      'Modelos dos e-mails enviados pelo sistema (por exemplo, o alerta de preço disparado).',
  },
  '/admin/feature-engagement': {
    purpose: 'Uso das telas: mais visitadas, ações por tipo e eventos recentes.',
  },
  '/admin/aliquotas-reforma': {
    purpose:
      'Alíquotas da reforma tributária (CBS e IBS) para notas a partir de 1/1/2027 que não trazem esses valores. Nenhuma vem pré-cadastrada.',
  },
  '/admin/backlog': {
    purpose:
      'Lista de funcionalidades com o que foi verificado no código e nos dados reais; o status fica salvo no banco.',
  },
  '/admin/deploy-guide': {
    purpose: 'Passo a passo para colocar o sistema em produção.',
  },
  '/perfil': {
    purpose: 'Seu perfil e configurações da conta.',
  },
  '/configuracoes': {
    purpose: 'Sua conta, notificações e assinatura.',
  },
  '/curso': {
    purpose: 'Trilhas de aprendizado para usar o PreçoBR, do básico ao avançado.',
  },
  '/manual-operacional': {
    purpose: 'Manual operacional: o que cada tela faz e quem pode abrir cada uma.',
  },
  '/manual-tecnico': {
    purpose: 'Manual técnico: arquitetura, banco de dados, rotinas agendadas e funções.',
  },
  '/login': {
    purpose: 'Entrar no PreçoBR com e-mail e senha.',
  },
  '/recuperar-senha': {
    purpose: 'Recuperar o acesso: enviamos um link por e-mail para criar uma nova senha.',
  },
  '/cancelar-email': {
    purpose:
      'Parar de receber um relatório por e-mail: confirme com um clique, sem precisar entrar na conta.',
  },
};

/** Páginas que abrem sem login (conferido com e2e/routes.ts PUBLIC_PAGES). */
export const PUBLIC_HELP_PATHS = [
  '/login',
  '/recuperar-senha',
  '/cancelar-email',
  '/curso',
  '/tendencias-publicas',
  '/metodologia',
];

export function getPageHelp(pathname: string | null | undefined): PageHelpEntry | null {
  if (!pathname) return null;
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return PAGE_HELP[clean] ?? null;
}
