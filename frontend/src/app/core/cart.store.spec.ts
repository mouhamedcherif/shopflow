import { TestBed } from '@angular/core/testing';
import { CartStore } from './cart.store';
import { Product } from './models';

const product: Product = {
  id: 1, name: 'Clavier', sku: 'SF-00001', description: null, price: 50, stock: 3, categoryId: 1, categoryName: 'Info',
  version: 0,
};

describe('CartStore', () => {
  let store: CartStore;

  beforeEach(() => {
    localStorage.clear();
    store = TestBed.inject(CartStore);
  });

  it('calcule le nombre d’articles et le total', () => {
    store.add(product);
    store.add(product);
    expect(store.count()).toBe(2);
    expect(store.total()).toBe(100);
  });

  it('ne dépasse jamais le stock disponible', () => {
    for (let i = 0; i < 10; i++) store.add(product);
    expect(store.count()).toBe(3);
  });

  it('supprime la ligne quand la quantité tombe à 0', () => {
    store.add(product);
    store.setQuantity(product.id, 0);
    expect(store.items()).toEqual([]);
  });

  it('setQuantity respecte aussi le stock et la limite de 100 par ligne de l’API', () => {
    store.add(product);
    store.setQuantity(product.id, 50); // stock = 3
    expect(store.count()).toBe(3);

    const bigStock = { ...product, id: 2, stock: 500 };
    store.add(bigStock);
    store.setQuantity(bigStock.id, 250);
    expect(store.items().find((i) => i.product.id === 2)?.quantity).toBe(100); // @Max(100) côté Java
  });

  it('n’ajoute pas un produit en rupture de stock', () => {
    store.add({ ...product, id: 9, stock: 0 });
    expect(store.items()).toEqual([]);
  });
});

describe('CartStore.sync — mise à jour depuis le serveur', () => {
  let store: CartStore;
  const chaise: Product = { ...product, id: 4, name: 'Chaise', price: 349, stock: 15 };
  const bureau: Product = { ...product, id: 5, name: 'Bureau', price: 599, stock: 8 };

  beforeEach(() => {
    localStorage.clear();
    store = TestBed.inject(CartStore);
    store.add(product);            // id 1, quantité 1
    store.add(chaise);
    store.setQuantity(4, 5);       // 5 chaises
    store.add(bureau);
  });

  it('met à jour prix et stock, retire les produits disparus, et explique chaque changement', () => {
    const changes = store.sync(new Map<number, Product | null>([
      [4, { ...chaise, price: 399, stock: 2 }], // prix en hausse ET plus que 2 en stock
      [5, null],                                // supprimé du catalogue
      // id 1 absent : pas pu vérifier → conservé tel quel
    ]));

    expect(changes).toEqual([
      { kind: 'price', name: 'Chaise', oldPrice: 349, newPrice: 399 },
      { kind: 'quantity', name: 'Chaise', oldQuantity: 5, newQuantity: 2 },
      { kind: 'removed', name: 'Bureau' },
    ]);
    expect(store.items().map((i) => [i.product.id, i.quantity, i.product.price])).toEqual([
      [1, 1, 50],
      [4, 2, 399],
    ]);
    expect(store.total()).toBe(50 + 2 * 399); // le total affiché = ce qui sera facturé
  });

  it('un produit passé en rupture est retiré', () => {
    const changes = store.sync(new Map([[5, { ...bureau, stock: 0 }]]));
    expect(changes).toEqual([{ kind: 'removed', name: 'Bureau' }]);
    expect(store.items().some((i) => i.product.id === 5)).toBe(false);
  });

  it('rien n’a changé : aucun message', () => {
    expect(store.sync(new Map([[4, chaise], [5, bureau]]))).toEqual([]);
  });
});

describe('CartStore — robustesse du stockage', () => {
  afterEach(() => localStorage.clear());

  it.each([['{}'], ['"texte"'], ['[{"quantity":2}]'], ['null']])(
    'un localStorage corrompu (%s) donne un panier vide au lieu de planter',
    (raw) => {
      localStorage.setItem('shopflow.cart', raw);
      const store = TestBed.inject(CartStore);
      expect(store.items()).toEqual([]);
      expect(store.count()).toBe(0);
      expect(store.total()).toBe(0);
    },
  );

  it('un ajout fait dans un AUTRE onglet est repris ici (événement storage)', () => {
    localStorage.clear();
    const store = TestBed.inject(CartStore);
    store.add(product);

    // L'autre onglet a ajouté un 2e produit et écrit le panier complet dans localStorage
    const otherTab = JSON.stringify([{ product, quantity: 1 }, { product: { ...product, id: 2 }, quantity: 2 }]);
    window.dispatchEvent(new StorageEvent('storage', { key: 'shopflow.cart', newValue: otherTab }));

    expect(store.count()).toBe(3);
    store.add(product); // la modification suivante ne doit PAS écraser l'ajout de l'autre onglet
    expect(store.items().map((i) => i.product.id)).toEqual([1, 2]);
  });
});
