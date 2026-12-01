import { Injectable, computed, effect, signal } from '@angular/core';
import { CartItem, Product } from './models';

const CART_KEY = 'shopflow.cart';

/**
 * Store du panier basé sur les signals :
 *  - signal()   : état modifiable
 *  - computed() : valeurs dérivées, recalculées automatiquement
 *  - effect()   : effet de bord (persistance localStorage)
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly _items = signal<CartItem[]>(this.load());

  readonly items = this._items.asReadonly();
  readonly count = computed(() => this._items().reduce((n, i) => n + i.quantity, 0));
  readonly total = computed(() => this._items().reduce((s, i) => s + i.product.price * i.quantity, 0));

  constructor() {
    effect(() => localStorage.setItem(CART_KEY, JSON.stringify(this._items())));
  }

  add(product: Product): void {
    this._items.update((items) => {
      const existing = items.find((i) => i.product.id === product.id);
      // Immutabilité : on crée toujours un NOUVEAU tableau
      return existing
        ? items.map((i) =>
            i.product.id === product.id ? { ...i, quantity: Math.min(i.quantity + 1, product.stock) } : i,
          )
        : [...items, { product, quantity: 1 }];
    });
  }

  setQuantity(productId: number, quantity: number): void {
    this._items.update((items) =>
      quantity <= 0
        ? items.filter((i) => i.product.id !== productId)
        : items.map((i) => (i.product.id === productId ? { ...i, quantity } : i)),
    );
  }

  clear(): void {
    this._items.set([]);
  }

  private load(): CartItem[] {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY) ?? '[]') as CartItem[];
    } catch {
      return [];
    }
  }
}
