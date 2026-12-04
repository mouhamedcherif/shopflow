import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Page, Product, ProductRequest } from '../../core/models';
import { AdminProducts } from './admin-products';

const routeur: Product = {
  id: 6, name: 'Routeur Wi-Fi 7', sku: 'SF-00006', description: null, price: 279, stock: 29,
  categoryId: 3, categoryName: 'Réseau', version: 4,
};

describe('AdminProducts', () => {
  let sent: { id: number | null; body: ProductRequest }[];
  let updateReply: () => Observable<Product>;
  let serverProduct: Product;
  let pagesAsked: number[];

  async function setup() {
    sent = [];
    pagesAsked = [];
    const api = {
      categories: () => of([{ id: 3, name: 'Réseau' }]),
      searchProducts: (_q: string, _c: number | null, page: number) => {
        pagesAsked.push(page);
        const result: Page<Product> = { content: [routeur], page: { size: 20, number: page, totalElements: 45, totalPages: 3 } };
        return of(result);
      },
      updateProduct: (id: number, body: ProductRequest) => {
        sent.push({ id, body });
        return updateReply();
      },
      createProduct: (body: ProductRequest) => {
        sent.push({ id: null, body });
        return of({ ...routeur, id: 99 });
      },
      getProduct: () => of(serverProduct),
    };
    TestBed.configureTestingModule({ imports: [AdminProducts], providers: [{ provide: ApiService, useValue: api }] });
    const fixture = TestBed.createComponent(AdminProducts);
    await fixture.whenStable();
    return fixture;
  }

  it('envoie la version LUE avec la modification (le serveur refusera si elle a changé)', async () => {
    updateReply = () => of({ ...routeur, price: 299, version: 5 });
    const cmp = (await setup()).componentInstance;
    cmp.edit(routeur);
    cmp.form.controls.price.setValue(299);
    cmp.save();
    expect(sent).toEqual([{ id: 6, body: expect.objectContaining({ price: 299, stock: 29, version: 4 }) }]);
    expect(cmp.editing()).toBeNull(); // succès : formulaire remis à zéro
  });

  it('409 car le produit a changé entre-temps : les valeurs ACTUELLES sont rechargées dans le formulaire', async () => {
    updateReply = () => throwError(() => new HttpErrorResponse({ status: 409 }));
    serverProduct = { ...routeur, stock: 26, version: 5 }; // 3 routeurs vendus pendant l'édition
    const cmp = (await setup()).componentInstance;
    cmp.edit(routeur);
    cmp.form.controls.price.setValue(299);
    cmp.save();

    expect(cmp.form.controls.stock.value).toBe(26); // plus le stock périmé (29)
    expect(cmp.editing()?.version).toBe(5);         // le prochain envoi portera la bonne version
  });

  it('409 pour un SKU déjà pris (produit inchangé) : la saisie de l’admin est conservée', async () => {
    updateReply = () => throwError(() => new HttpErrorResponse({ status: 409 }));
    serverProduct = routeur; // même version : ce n'est pas une modification concurrente
    const cmp = (await setup()).componentInstance;
    cmp.edit(routeur);
    cmp.form.controls.sku.setValue('SF-00001');
    cmp.save();
    expect(cmp.form.controls.sku.value).toBe('SF-00001');
  });

  it('un double-clic n’envoie qu’une requête', async () => {
    const reply = new Subject<Product>();
    updateReply = () => reply;
    const cmp = (await setup()).componentInstance;
    cmp.edit(routeur);
    cmp.save();
    cmp.save();
    expect(sent).toHaveLength(1);
    reply.next(routeur);
    reply.complete();
    expect(cmp.saving()).toBe(false);
  });

  it('création : version null ; reset() remet des valeurs (pas null) grâce à nonNullable', async () => {
    const cmp = (await setup()).componentInstance;
    cmp.form.setValue({ name: 'Webcam', sku: 'web-1', description: '', price: 59.9, stock: 10, categoryId: 3 });
    cmp.save();
    expect(sent[0]).toEqual({ id: null, body: expect.objectContaining({ version: null, description: null }) });
    expect(cmp.form.controls.name.value).toBe('');
    expect(cmp.form.controls.stock.value).toBe(0);
  });

  it('la liste est paginée (plus de produits invisibles au-delà de 100)', async () => {
    const fixture = await setup();
    expect(pagesAsked).toEqual([0]);
    fixture.componentInstance.reload(2);
    expect(pagesAsked).toEqual([0, 2]);
    expect(fixture.componentInstance.total()).toBe(45);
  });
});
