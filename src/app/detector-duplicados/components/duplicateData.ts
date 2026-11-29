export interface DuplicateProduct {
  id: string;
  name: string;
  brand: string;
  ean: string;
  unit: string;
  category: string;
  chains: string[];
  avgPrice: number;
  imageUrl?: string;
}

export interface DuplicateGroup {
  id: string;
  productName: string;
  category: string;
  confidence: number;
  status: 'pending' | 'merged' | 'dismissed';
  canonicalProductId?: string;
  products: DuplicateProduct[];
  matchReasons: string[];
  detectedAt: string;
}

export const duplicateGroups: DuplicateGroup[] = [
  {
    id: 'dup-001',
    productName: 'Arroz Branco Tipo 1 5kg',
    category: 'Grãos e Cereais',
    confidence: 97,
    status: 'pending',
    detectedAt: '2026-09-15T08:00:00Z',
    matchReasons: ['EAN idêntico', 'Nome 94% similar', 'Mesma categoria'],
    products: [
      { id: 'p-001', name: 'Arroz Branco Tipo 1 5kg', brand: 'Tio João', ean: '7891234560001', unit: '5kg', category: 'Grãos', chains: ['Carrefour', 'Assaí'], avgPrice: 24.90 },
      { id: 'p-002', name: 'Arroz Branco T1 5 Kg', brand: 'Tio João', ean: '7891234560001', unit: '5kg', category: 'Cereais', chains: ['Mateus', 'GPA'], avgPrice: 25.50 },
      { id: 'p-003', name: 'Arroz Tio João Tipo 1 5KG', brand: 'Tio João', ean: '7891234560001', unit: '5kg', category: 'Grãos e Cereais', chains: ['Cencosud'], avgPrice: 24.70 },
    ],
  },
  {
    id: 'dup-002',
    productName: 'Leite Integral UHT 1L',
    category: 'Laticínios',
    confidence: 91,
    status: 'pending',
    detectedAt: '2026-09-15T07:30:00Z',
    matchReasons: ['Nome 91% similar', 'Mesma marca', 'Mesmo volume'],
    products: [
      { id: 'p-004', name: 'Leite Integral UHT 1L', brand: 'Italac', ean: '7891234560010', unit: '1L', category: 'Laticínios', chains: ['Carrefour', 'Mateus'], avgPrice: 5.49 },
      { id: 'p-005', name: 'Leite UHT Integral 1 Litro', brand: 'Italac', ean: '7891234560011', unit: '1L', category: 'Bebidas Lácteas', chains: ['Assaí'], avgPrice: 5.29 },
    ],
  },
  {
    id: 'dup-003',
    productName: 'Óleo de Soja 900ml',
    category: 'Óleos e Gorduras',
    confidence: 88,
    status: 'pending',
    detectedAt: '2026-09-14T22:00:00Z',
    matchReasons: ['EAN similar', 'Mesmo volume', 'Categoria idêntica'],
    products: [
      { id: 'p-006', name: 'Óleo de Soja Refinado 900ml', brand: 'Liza', ean: '7891234560020', unit: '900ml', category: 'Óleos', chains: ['GPA', 'Cencosud'], avgPrice: 7.99 },
      { id: 'p-007', name: 'Óleo Soja 900 ml Liza', brand: 'Liza', ean: '7891234560020', unit: '900ml', category: 'Óleos e Gorduras', chains: ['Carrefour'], avgPrice: 8.19 },
    ],
  },
  {
    id: 'dup-004',
    productName: 'Feijão Carioca 1kg',
    category: 'Grãos e Cereais',
    confidence: 79,
    status: 'pending',
    detectedAt: '2026-09-14T18:00:00Z',
    matchReasons: ['Nome 79% similar', 'Mesma categoria'],
    products: [
      { id: 'p-008', name: 'Feijão Carioca 1kg', brand: 'Camil', ean: '7891234560030', unit: '1kg', category: 'Grãos', chains: ['Mateus', 'Assaí'], avgPrice: 8.90 },
      { id: 'p-009', name: 'Feijão Carioca Camil 1 Kg', brand: 'Camil', ean: '7891234560031', unit: '1kg', category: 'Grãos e Cereais', chains: ['Carrefour', 'GPA'], avgPrice: 9.20 },
    ],
  },
  {
    id: 'dup-005',
    productName: 'Açúcar Cristal 1kg',
    category: 'Açúcares',
    confidence: 72,
    status: 'pending',
    detectedAt: '2026-09-14T14:00:00Z',
    matchReasons: ['Nome 72% similar', 'Mesmo peso'],
    products: [
      { id: 'p-010', name: 'Açúcar Cristal 1kg', brand: 'União', ean: '7891234560040', unit: '1kg', category: 'Açúcares', chains: ['Carrefour'], avgPrice: 4.49 },
      { id: 'p-011', name: 'Açúcar Cristal União 1KG', brand: 'União', ean: '7891234560041', unit: '1kg', category: 'Doces e Açúcares', chains: ['Cencosud', 'Mateus'], avgPrice: 4.69 },
    ],
  },
  {
    id: 'dup-006',
    productName: 'Macarrão Espaguete 500g',
    category: 'Massas',
    confidence: 65,
    status: 'pending',
    detectedAt: '2026-09-14T10:00:00Z',
    matchReasons: ['Nome 65% similar', 'Mesma categoria'],
    products: [
      { id: 'p-012', name: 'Macarrão Espaguete 500g', brand: 'Barilla', ean: '7891234560050', unit: '500g', category: 'Massas', chains: ['GPA'], avgPrice: 6.99 },
      { id: 'p-013', name: 'Espaguete Barilla 500 g', brand: 'Barilla', ean: '7891234560051', unit: '500g', category: 'Massas e Farinhas', chains: ['Carrefour', 'Assaí'], avgPrice: 7.29 },
    ],
  },
  {
    id: 'dup-007',
    productName: 'Café Torrado e Moído 500g',
    category: 'Bebidas',
    confidence: 95,
    status: 'merged',
    canonicalProductId: 'p-014',
    detectedAt: '2026-09-13T09:00:00Z',
    matchReasons: ['EAN idêntico', 'Nome 95% similar'],
    products: [
      { id: 'p-014', name: 'Café Torrado e Moído 500g', brand: 'Pilão', ean: '7891234560060', unit: '500g', category: 'Bebidas', chains: ['Carrefour', 'GPA', 'Mateus'], avgPrice: 18.90 },
      { id: 'p-015', name: 'Café Pilão Torrado Moído 500g', brand: 'Pilão', ean: '7891234560060', unit: '500g', category: 'Cafés', chains: ['Assaí'], avgPrice: 19.20 },
    ],
  },
  {
    id: 'dup-008',
    productName: 'Sabão em Pó 1kg',
    category: 'Limpeza',
    confidence: 58,
    status: 'dismissed',
    detectedAt: '2026-09-13T06:00:00Z',
    matchReasons: ['Nome 58% similar'],
    products: [
      { id: 'p-016', name: 'Sabão em Pó Omo 1kg', brand: 'Omo', ean: '7891234560070', unit: '1kg', category: 'Limpeza', chains: ['Carrefour'], avgPrice: 14.90 },
      { id: 'p-017', name: 'Sabão em Pó Ariel 1kg', brand: 'Ariel', ean: '7891234560080', unit: '1kg', category: 'Limpeza', chains: ['GPA'], avgPrice: 13.50 },
    ],
  },
];
