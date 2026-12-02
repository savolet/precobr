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

// The hardcoded sample dataset that used to live here was removed: groups now come from the database.
