import { TestBed } from '@angular/core/testing';
import { CartStore } from './cart.store';
import { Product } from './models';

const product: Product = {
  id: 1, name: 'Clavier', description: null, price: 50, stock: 3, categoryId: 1, categoryName: 'Info',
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
});
