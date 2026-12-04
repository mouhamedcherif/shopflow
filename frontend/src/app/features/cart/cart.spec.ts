import { registerLocaleData } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CartStore } from '../../core/cart.store';
import { Product } from '../../core/models';
import { Cart } from './cart';

registerLocaleData(localeFr);

const base: Product = {
  id: 0, name: '', sku: 'SF-0', description: null, price: 0, stock: 10, categoryId: 1, categoryName: 'Info',
  version: 0,
};
const chaise = { ...base, id: 4, name: 'Chaise ergonomique', price: 349, stock: 15 };
const bureau = { ...base, id: 5, name: 'Bureau assis-debout', price: 599, stock: 8 };
const souris = { ...base, id: 7, name: 'Souris', price: 20, stock: 50 };

describe('Cart — vérification du panier à l’ouverture', () => {
  /** Réponses de la fausse API, par id de produit. */
  let server: Record<number, () => Observable<Product>>;

  async function open() {
    TestBed.configureTestingModule({
      imports: [Cart],
      providers: [
        { provide: LOCALE_ID, useValue: 'fr-FR' }, // comme app.config.ts : 349,00 €
        provideRouter([]),
        { provide: ApiService, useValue: { getProduct: (id: number) => server[id]() } },
        { provide: MatSnackBar, useValue: { open: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(Cart);
    await fixture.whenStable();
    return fixture;
  }

  beforeEach(() => {
    // Panier enregistré lors d'une visite précédente (copie des produits À CE MOMENT-LÀ)
    localStorage.setItem('shopflow.cart', JSON.stringify([chaise, bureau, souris].map((product) => ({ product, quantity: 1 }))));
  });

  afterEach(() => localStorage.clear());

  it('signale la hausse de prix, retire le produit supprimé, garde celui qu’on n’a pas pu vérifier', async () => {
    server = {
      4: () => of({ ...chaise, price: 399 }),
      5: () => throwError(() => new HttpErrorResponse({ status: 404 })),
      7: () => throwError(() => new HttpErrorResponse({ status: 0 })), // réseau : on ne sait pas
    };
    const fixture = await open();
    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');

    expect(text).toContain('Votre panier a été mis à jour');
    // fr-FR : virgule décimale, espace insécable avant € (normalisée en espace par le replace ci-dessus)
    expect(text).toContain('Le prix de « Chaise ergonomique » est passé de 349,00 € à 399,00 €.');
    expect(text).toContain('« Bureau assis-debout » n\'est plus disponible et a été retiré.');
    expect(text).not.toContain('Souris »'); // aucun message pour la souris...
    expect(TestBed.inject(CartStore).items().map((i) => i.product.id)).toEqual([4, 7]); // ...mais elle reste
  });

  it('« Valider la commande » est désactivé tant que la vérification n’est pas terminée', async () => {
    const pendingChaise = new Subject<Product>();
    server = { 4: () => pendingChaise, 5: () => of(bureau), 7: () => of(souris) };
    const fixture = await open();
    const validate = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((b) => b.textContent?.includes('commander') || b.textContent?.includes('Valider')) as HTMLButtonElement;

    expect(validate().disabled).toBe(true);
    pendingChaise.next(chaise);
    pendingChaise.complete();
    await fixture.whenStable();
    expect(validate().disabled).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('mis à jour'); // rien n'a changé
  });
});
