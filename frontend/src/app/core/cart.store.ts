import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { CartItem, Product } from './models';

const CART_KEY = 'shopflow.cart';
/** Même limite que @Max(100) sur OrderItemRequest.quantity côté Java. */
export const MAX_QUANTITY_PER_LINE = 100;

/** Ce qui a changé dans le panier après comparaison avec le serveur (voir sync). */
export type CartChange =
  | { kind: 'removed'; name: string }
  | { kind: 'price'; name: string; oldPrice: number; newPrice: number }
  | { kind: 'quantity'; name: string; oldQuantity: number; newQuantity: number };

/**
 * Store du panier basé sur les signals :
 *  - signal()   : état modifiable (privé : seul le store le modifie)
 *  - computed() : valeurs dérivées, recalculées automatiquement
 *  - effect()   : effet de bord (persistance localStorage)
 *
 * Les règles (stock, limite par ligne) vivent ICI, pas dans les templates : un bouton désactivé
 * n'est pas une garantie, n'importe quel appelant du store doit obtenir un panier valide.
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly _items = signal<CartItem[]>(this.load(localStorage.getItem(CART_KEY)));

  readonly items = this._items.asReadonly();
  readonly count = computed(() => this._items().reduce((n, i) => n + i.quantity, 0));
  readonly total = computed(() => this._items().reduce((s, i) => s + i.product.price * i.quantity, 0));

  constructor() {
    effect(() => localStorage.setItem(CART_KEY, JSON.stringify(this._items())));

    // Plusieurs onglets ouverts : chacun a son propre signal. Sans cette écoute, l'onglet B
    // ignorerait un ajout fait dans l'onglet A, puis l'écraserait à sa prochaine modification.
    // Pas de boucle infinie : l'effect réécrit une valeur IDENTIQUE, et le navigateur n'émet
    // "storage" que si la valeur change (et seulement vers les AUTRES onglets).
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_KEY) this._items.set(this.load(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', onStorage));
  }

  add(product: Product): void {
    if (product.stock <= 0) return;
    this._items.update((items) => {
      const existing = items.find((i) => i.product.id === product.id);
      // Immutabilité : on crée toujours un NOUVEAU tableau
      return existing
        ? items.map((i) => (i.product.id === product.id ? { ...i, quantity: clamp(i.quantity + 1, product) } : i))
        : [...items, { product, quantity: 1 }];
    });
  }

  setQuantity(productId: number, quantity: number): void {
    this._items.update((items) =>
      quantity <= 0
        ? items.filter((i) => i.product.id !== productId)
        : items.map((i) => (i.product.id === productId ? { ...i, quantity: clamp(quantity, i.product) } : i)),
    );
  }

  clear(): void {
    this._items.set([]);
  }

  /**
   * Remplace la copie des produits gardée dans le panier par leur version à jour (serveur).
   *  - fresh.get(id) === null      → produit supprimé : ligne retirée
   *  - absent de fresh             → pas pu vérifier (réseau) : ligne conservée telle quelle
   *  - stock à 0                   → ligne retirée
   *  - prix différent              → prix mis à jour
   *  - quantité > nouveau stock    → quantité réduite
   * Renvoie la liste des changements, pour les expliquer à l'utilisateur.
   */
  sync(fresh: ReadonlyMap<number, Product | null>): CartChange[] {
    const changes: CartChange[] = [];
    const next: CartItem[] = [];
    for (const item of this._items()) {
      if (!fresh.has(item.product.id)) {
        next.push(item);
        continue;
      }
      const product = fresh.get(item.product.id) ?? null;
      const name = (product ?? item.product).name;
      if (product === null || product.stock <= 0) {
        changes.push({ kind: 'removed', name });
        continue;
      }
      if (product.price !== item.product.price) {
        changes.push({ kind: 'price', name, oldPrice: item.product.price, newPrice: product.price });
      }
      const quantity = clamp(item.quantity, product);
      if (quantity !== item.quantity) {
        changes.push({ kind: 'quantity', name, oldQuantity: item.quantity, newQuantity: quantity });
      }
      next.push({ product, quantity });
    }
    this._items.set(next);
    return changes;
  }

  /**
   * Relit le panier depuis le stockage SANS lui faire confiance : il a pu être modifié à la main,
   * écrit par une ancienne version de l'application, ou être corrompu. On ne garde que les lignes
   * valides ; tout le reste donne un panier vide plutôt qu'une application qui plante.
   */
  private load(raw: string | null): CartItem[] {
    try {
      const data: unknown = JSON.parse(raw ?? '[]');
      return Array.isArray(data) ? data.filter(isCartItem) : [];
    } catch {
      return [];
    }
  }
}

function clamp(quantity: number, product: Product): number {
  return Math.min(quantity, product.stock, MAX_QUANTITY_PER_LINE);
}

function isCartItem(x: unknown): x is CartItem {
  const item = x as CartItem | null;
  return (
    typeof item?.quantity === 'number' && item.quantity > 0 &&
    typeof item.product?.id === 'number' &&
    typeof item.product.price === 'number' &&
    typeof item.product.stock === 'number' &&
    typeof item.product.name === 'string'
  );
}
