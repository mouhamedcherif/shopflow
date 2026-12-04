import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Page, Product } from '../../core/models';
import { ProductList } from './product-list';

const page: Page<Product> = { content: [], page: { size: 12, number: 0, totalElements: 30, totalPages: 3 } };

describe('ProductList', () => {
  let calls: { q: string; cat: number | null; page: number }[];

  /** failures : nombre d'appels qui échouent avant que l'API ne réponde normalement. */
  async function setup(failures = 0) {
    calls = [];
    const api = {
      categories: () => of([{ id: 1, name: 'Informatique' }, { id: 2, name: 'Bureau' }]),
      searchProducts: (q: string, cat: number | null, p: number) => {
        calls.push({ q, cat, page: p });
        return calls.length <= failures ? throwError(() => new Error('API arrêtée')) : of(page);
      },
    };
    TestBed.configureTestingModule({
      imports: [ProductList],
      providers: [{ provide: ApiService, useValue: api }, { provide: MatSnackBar, useValue: { open: () => undefined } }],
    });
    const fixture = TestBed.createComponent(ProductList);
    await fixture.whenStable();
    return fixture;
  }

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('une recherche tapée depuis la page 2 ne déclenche QU’UNE requête : nouveau texte, page 0', async () => {
    const fixture = await setup();
    const cmp = fixture.componentInstance;

    cmp.onPage({ pageIndex: 2, pageSize: 12, length: 30 });
    await fixture.whenStable();
    calls = [];

    cmp.search.setValue('cla');
    await fixture.whenStable();
    await wait(350); // > debounceTime(300)
    await fixture.whenStable();

    expect(calls).toEqual([{ q: 'cla', cat: null, page: 0 }]);
  });

  it('recliquer sur la catégorie active la laisse sélectionnée (écran = filtre réel)', async () => {
    const fixture = await setup();
    const chip = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('mat-chip-option')]
      .find((c) => c.textContent?.includes('Informatique')) as HTMLElement;
    // Le rôle "option" et aria-selected sont portés par le <button> interne du chip
    const option = () => chip().querySelector('button') as HTMLButtonElement;

    option().click();
    await fixture.whenStable();
    expect(fixture.componentInstance.categoryId()).toBe(1);
    expect(option().getAttribute('aria-selected')).toBe('true');

    option().click(); // deuxième clic sur la même catégorie
    await fixture.whenStable();
    expect(fixture.componentInstance.categoryId()).toBe(1);
    expect(option().getAttribute('aria-selected')).toBe('true');
  });

  it('API en panne : « indisponible » (pas « aucun produit »), puis « Réessayer » relance la requête', async () => {
    const fixture = await setup(1); // le 1er appel échoue
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text()).toContain('Le catalogue est momentanément indisponible.');
    expect(text()).not.toContain('Aucun produit ne correspond');

    const retry = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Réessayer')) as HTMLButtonElement;
    retry.click();
    await fixture.whenStable();

    expect(calls).toHaveLength(2); // mêmes critères, nouvelle tentative
    expect(text()).not.toContain('indisponible');
    expect(text()).toContain('Aucun produit ne correspond'); // l'API répond (page vide dans ce test)
  });

  it('sélectionner une catégorie au CLAVIER (Espace) applique bien le filtre', async () => {
    const fixture = await setup();
    const bureau = [...(fixture.nativeElement as HTMLElement).querySelectorAll('mat-chip-option button')]
      .find((b) => b.textContent?.includes('Bureau')) as HTMLButtonElement;

    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    Object.defineProperty(space, 'keyCode', { get: () => 32 }); // Material lit encore keyCode
    bureau.dispatchEvent(space);
    await fixture.whenStable();

    expect(fixture.componentInstance.categoryId()).toBe(2);
    expect(bureau.getAttribute('aria-selected')).toBe('true');
  });
});
