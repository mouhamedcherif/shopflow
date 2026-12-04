import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatPaginatorModule } from '@angular/material/paginator';
import { finalize } from 'rxjs';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ApiService } from '../../core/api.service';
import { Product, ProductRequest } from '../../core/models';

@Component({
  selector: 'app-admin-products',
  imports: [
    CurrencyPipe, ReactiveFormsModule, MatTableModule, MatButtonModule, MatIconModule,
    MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatPaginatorModule,
  ],
  template: `
    <h1>Administration — Produits</h1>

    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ editing() ? 'Modifier le produit #' + editing()!.id : 'Nouveau produit' }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <form [formGroup]="form" (ngSubmit)="save()" class="form">
          <mat-form-field appearance="outline"><mat-label>Nom</mat-label><input matInput formControlName="name" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>SKU</mat-label><input matInput formControlName="sku" placeholder="SF-00042" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Prix (€)</mat-label><input matInput type="number" step="0.01" formControlName="price" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Stock</mat-label><input matInput type="number" formControlName="stock" /></mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Catégorie</mat-label>
            <mat-select formControlName="categoryId">
              @for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" class="wide"><mat-label>Description</mat-label><textarea matInput formControlName="description"></textarea></mat-form-field>
          <div class="wide">
            <button mat-flat-button type="submit" [disabled]="form.invalid || saving()">Enregistrer</button>
            @if (editing()) { <button mat-button type="button" (click)="reset()">Annuler</button> }
          </div>
        </form>
      </mat-card-content>
    </mat-card>

    <table mat-table [dataSource]="products()">
      <ng-container matColumnDef="id"><th mat-header-cell *matHeaderCellDef>#</th><td mat-cell *matCellDef="let p">{{ p.id }}</td></ng-container>
      <ng-container matColumnDef="name"><th mat-header-cell *matHeaderCellDef>Nom</th><td mat-cell *matCellDef="let p">{{ p.name }}</td></ng-container>
      <ng-container matColumnDef="sku"><th mat-header-cell *matHeaderCellDef>SKU</th><td mat-cell *matCellDef="let p">{{ p.sku }}</td></ng-container>
      <ng-container matColumnDef="category"><th mat-header-cell *matHeaderCellDef>Catégorie</th><td mat-cell *matCellDef="let p">{{ p.categoryName }}</td></ng-container>
      <ng-container matColumnDef="price"><th mat-header-cell *matHeaderCellDef>Prix</th><td mat-cell *matCellDef="let p">{{ p.price | currency: 'EUR' }}</td></ng-container>
      <ng-container matColumnDef="stock"><th mat-header-cell *matHeaderCellDef>Stock</th><td mat-cell *matCellDef="let p">{{ p.stock }}</td></ng-container>
      <ng-container matColumnDef="actions">
        <th mat-header-cell *matHeaderCellDef></th>
        <td mat-cell *matCellDef="let p">
          <button mat-icon-button (click)="edit(p)" aria-label="Modifier"><mat-icon>edit</mat-icon></button>
          <button mat-icon-button (click)="remove(p)" aria-label="Supprimer"><mat-icon>delete</mat-icon></button>
        </td>
      </ng-container>
      <tr mat-header-row *matHeaderRowDef="columns"></tr>
      <tr mat-row *matRowDef="let row; columns: columns"></tr>
    </table>
    <!-- Sans pagination, l'API plafonnant à 100 éléments, le 101e produit serait invisible ici -->
    <mat-paginator [length]="total()" [pageSize]="pageSize" [pageIndex]="page()" [hidePageSize]="true"
                   (page)="reload($event.pageIndex)" />
  `,
  styles: `
    .form { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .wide { grid-column: 1 / -1; }
    table { margin-top: 24px; }
  `,
})
export class AdminProducts {
  private readonly api = inject(ApiService);
  readonly columns = ['id', 'name', 'sku', 'category', 'price', 'stock', 'actions'];
  readonly categories = toSignal(this.api.categories(), { initialValue: [] });
  readonly products = signal<Product[]>([]);
  readonly total = signal(0);
  readonly page = signal(0);
  readonly pageSize = 20;
  /** Produit en cours de modification, tel que LU (dont sa version) ; null = création. */
  readonly editing = signal<Product | null>(null);
  readonly saving = signal(false);

  /**
   * nonNullable : reset() revient aux valeurs initiales au lieu de null. Le type de chaque champ
   * est donc exact (string, number...), sauf price et categoryId, volontairement "| null" (vides
   * au départ, rendus obligatoires par Validators.required).
   */
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    // Même règle que @Pattern côté Java (le serveur reste l'autorité, le front aide l'utilisateur)
    sku: ['', [Validators.required, Validators.pattern(/^\s*[A-Za-z0-9-]{3,40}\s*$/)]],
    description: [''],
    price: [null as number | null, [Validators.required, Validators.min(0.01)]],
    stock: [0, [Validators.required, Validators.min(0)]],
    categoryId: [null as number | null, Validators.required],
  });

  constructor() {
    this.reload(0);
  }

  edit(p: Product): void {
    this.editing.set(p);
    this.form.setValue({ name: p.name, sku: p.sku, description: p.description ?? '', price: p.price, stock: p.stock, categoryId: p.categoryId });
  }

  save(): void {
    const v = this.form.getRawValue();
    // Le formulaire valide garantit price et categoryId non nuls : on le vérifie au lieu de le supposer
    if (this.form.invalid || this.saving() || v.price === null || v.categoryId === null) return;
    const editing = this.editing();
    const body: ProductRequest = {
      name: v.name, sku: v.sku, description: v.description || null, price: v.price, stock: v.stock,
      categoryId: v.categoryId,
      version: editing?.version ?? null, // la version VUE par l'admin : le serveur refuse si elle a changé
    };
    this.saving.set(true);
    const call = editing ? this.api.updateProduct(editing.id, body) : this.api.createProduct(body);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.reset();
        this.reload(this.page());
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 409 && editing) this.reloadIfChanged(editing);
      },
    });
  }

  remove(p: Product): void {
    if (confirm(`Supprimer « ${p.name} » ?`)) {
      this.api.deleteProduct(p.id).subscribe(() => this.reload(this.page()));
    }
  }

  reset(): void {
    this.editing.set(null);
    this.form.reset();
  }

  reload(page: number): void {
    this.page.set(page);
    this.api.searchProducts('', null, page, this.pageSize).subscribe((result) => {
      this.products.set(result.content);
      this.total.set(result.page.totalElements);
    });
  }

  /**
   * 409 sur une modification : soit le SKU est pris (le produit n'a pas changé : on garde la saisie),
   * soit le produit a été modifié entre-temps, par exemple par une commande qui a décrémenté le
   * stock (sa version a changé). Dans ce cas, on recharge les valeurs ACTUELLES dans le formulaire :
   * l'admin refait sa modification sur des données à jour au lieu d'écraser les ventes.
   */
  private reloadIfChanged(seen: Product): void {
    this.api.getProduct(seen.id, true).subscribe((fresh) => {
      if (fresh.version !== seen.version) {
        this.edit(fresh);
        this.reload(this.page());
      }
    });
  }
}
