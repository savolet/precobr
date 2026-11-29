'use client';

import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import ShoppingListInput from './components/ShoppingListInput';
import BasketOptimizerResults from './components/BasketOptimizerResults';
import OptimizerHeader from './components/OptimizerHeader';

export interface ShoppingListItem {
  itemId: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
}

export default function CestaOtimizadaPage() {
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>([]);
  const [submitted, setSubmitted] = useState(false);

  function handleOptimize(list: ShoppingListItem[]) {
    setShoppingList(list);
    setSubmitted(true);
  }

  function handleReset() {
    setShoppingList([]);
    setSubmitted(false);
  }

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="px-6 lg:px-8 xl:px-10 2xl:px-12 py-6 max-w-screen-2xl mx-auto">
          <OptimizerHeader />

          <div className="mt-5">
            <ShoppingListInput
              onOptimize={handleOptimize}
              onReset={handleReset}
              submitted={submitted}
              currentList={shoppingList}
            />
          </div>

          {submitted && shoppingList.length > 0 && (
            <div className="mt-5">
              <BasketOptimizerResults shoppingList={shoppingList} />
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
