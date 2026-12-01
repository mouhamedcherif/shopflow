import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CartStore } from '../../core/cart.store';
import { Page, Product } from '../../core/models';

@Component({
  selector: 'app-product-list',
  imports: [
    CurrencyPipe, ReactiveFormsModule, MatCardModule, MatButtonModule, MatIconModule,
    MatFormFieldModule, MatInputModule, MatChipsModule, MatPaginatorModule, MatProgressBarModule,
  ],
  template: `
    <h1>Catalogue</h1>

    <mat-form-field appearance="outline" class="search">
      <mat-label>Rechercher un produit</mat-label>
      <input matInput [formControl]="search" />
      <mat-icon matSuffix>search</mat-icon>
    </mat-form-field>

    <mat-chip-listbox aria-label="Catégories">
      <mat-chip-option [selected]="categoryId() === null" (click)="selectCategory(null)">Toutes</mat-chip-option>
      @for (c of categories(); track c.id) {
        <mat-chip-option [selected]="categoryId() === c.id" (click)="selectCategory(c.id)">{{ c.name }}</mat-chip-option>
      }
    </mat-chip-listbox>

    @if (loading()) { <mat-progress-bar mode="indeterminate" /> }

    <div class="grid">
      @for (p of result().content; track p.id) {
        <mat-card appearance="outlined">
          <mat-card-header>
            <mat-card-title>{{ p.name }}</mat-card-title>
            <mat-card-subtitle>{{ p.categoryName }}</mat-card-subtitle>
          </mat-card-header>
          <mat-card-content>
            <p>{{ p.description }}</p>
            <p class="price">{{ p.price | currency: 'EUR' }}</p>
            <p [class.low]="p.stock < 10">{{ p.stock > 0 ? p.stock + ' en stock' : 'Rupture de stock' }}</p>
          </mat-card-content>
          <mat-card-actions>
            <button mat-flat-button [disabled]="p.stock === 0" (click)="addToCart(p)">
              <mat-icon>add_shopping_cart</mat-icon> Ajouter
            </button>
          </mat-card-actions>
        </mat-card>
      } @empty {
        @if (!loading()) { <p>Aucun produit ne correspond à votre recherche.</p> }
      }
    </div>

    <mat-paginator [length]="result().page.totalElements" [pageSize]="pageSize" [pageIndex]="page()"
                   [hidePageSize]="true" (page)="onPage($event)" />
  `,
  styles: `
    .search { width: 100%; max-width: 480px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; margin: 16px 0; }
    .price { font-size: 1.3rem; font-weight: 600; }
    .low { color: var(--mat-sys-error); }
  `,
})
export class ProductList {
  private readonly api = inject(ApiService);
  private readonly cart = inject(CartStore);
  private readonly snackBar = inject(MatSnackBar);

  readonly pageSize = 12;
  readonly search = new FormControl('', { nonNullable: true });
  readonly categoryId = signal<number | null>(null);
  readonly page = signal(0);
  readonly loading = signal(false);

  readonly categories = toSignal(this.api.categories(), { initialValue: [] });

  /** Texte de recherche "stabilisé" : attend 300 ms sans frappe et ignore les doublons. */
  private readonly query = toSignal(
    this.search.valueChanges.pipe(startWith(''), debounceTime(300), map((v) => v.trim()), distinctUntilChanged()),
    { initialValue: '' },
  );

  /** Tous les critères réunis dans un seul signal calculé. */
  private readonly criteria = computed(() => ({ q: this.query(), cat: this.categoryId(), page: this.page() }));

  private readonly empty: Page<Product> = { content: [], page: { size: 0, number: 0, totalElements: 0, totalPages: 0 } };

  /**
   * Signal -> Observable -> requête HTTP -> Signal.
   * switchMap annule la requête précédente si les critères changent entre-temps.
   */
  readonly result = toSignal(
    toObservable(this.criteria).pipe(
      tap(() => this.loading.set(true)),
      switchMap(({ q, cat, page }) =>
        this.api.searchProducts(q, cat, page, this.pageSize).pipe(catchError(() => of(this.empty))),
      ),
      tap(() => this.loading.set(false)),
    ),
    { initialValue: this.empty },
  );

  constructor() {
    // Une nouvelle recherche revient toujours à la première page
    this.search.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.page.set(0));
  }

  selectCategory(id: number | null): void {
    this.categoryId.set(id);
    this.page.set(0);
  }

  onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
  }

  addToCart(p: Product): void {
    this.cart.add(p);
    this.snackBar.open(`« ${p.name} » ajouté au panier`, undefined, { duration: 2000 });
  }
}
