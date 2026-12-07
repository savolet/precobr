// Endereço (host) do catálogo VTEX de cada rede, por supermarket_chains.id.
// Fonte única: antes havia 5 cópias (daily/weekly-price-scan, catalog-discovery,
// price-scan-by-category e um storeCatalogs.ts sem uso). Conteúdo copiado sem mudança.

export const STORE_CATALOGS: Record<string, string> = {
  // South
  'chain-zaffari': 'www.zaffari.com.br',
  'chain-giassi': 'www.giassi.com.br',
  'chain-bistek': 'www.bistek.com.br',
  'chain-muffato': 'www.supermuffato.com.br',
  'chain-super-muffato-mt': 'www.supermuffato.com.br',
  'chain-super-muffato-pe': 'www.supermuffato.com.br',
  'chain-savegnago': 'www.savegnago.com.br',
  // Southeast
  'chain-supernosso-df': 'www.supernosso.com',
  'chain-super-nosso-es': 'www.supernosso.com',
  'chain-prezunic': 'www.prezunic.com.br',
  'chain-oba': 'www.hortifruti.com.br',
  'chain-hortifruti': 'www.hortifruti.com.br',
  // Center-West / Northeast
  'chain-bretas-go': 'www.bretas.com.br',
  'chain-gbarbosa-ba': 'www.gbarbosa.com.br',
  'chain-cencosud': 'www.gbarbosa.com.br',
  // Others with VTEX storefronts
  'chain-mambo': 'www.mambo.com.br',
  'chain-superprix': 'www.superprix.com.br',
  // Large groups (stricter bot protection – tried with browser-like headers)
  'chain-carrefour': 'mercado.carrefour.com.br',
  'chain-assai': 'www.assai.com.br',
  'chain-atacadao': 'www.atacadao.com.br',
  'chain-gpa': 'www.paodeacucar.com',
  'chain-pao-de-acucar-pr': 'www.paodeacucar.com',
  'chain-comper-go': 'www.comper.com.br',
  'chain-comper-ms': 'www.comper.com.br',
  'chain-fort-atacadista': 'www.fortatacadista.com.br',
  'chain-fort-atacadista-ms': 'www.fortatacadista.com.br',
  'chain-tenda': 'www.tendaatacado.com.br',
};

// Redes varridas pela descoberta de catálogo e pela varredura por categoria.
export const DISCOVERY_CHAINS = [
  'chain-zaffari',
  'chain-giassi',
  'chain-bistek',
  'chain-muffato',
  'chain-savegnago',
  'chain-supernosso-df',
  'chain-prezunic',
  'chain-oba',
  'chain-hortifruti',
  'chain-bretas-go',
  'chain-cencosud',
  'chain-gbarbosa-ba',
  'chain-atacadao',
];
