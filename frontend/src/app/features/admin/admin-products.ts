import { CurrencyPipe } from '@angular/common';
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
    MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule,
  ],
  template: `
    <h1>Administration — Produits</h1>

    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ editingId() ? 'Modifier le produit #' + editingId() : 'Nouveau produit' }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <form [formGroup]="form" (ngSubmit)="save()" class="form">
          <mat-form-field appearance="outline"><mat-label>Nom</mat-label><input matInput formControlName="name" /></mat-form-field>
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
            <button mat-flat-button type="submit" [disabled]="form.invalid">Enregistrer</button>
            @if (editingId()) { <button mat-button type="button" (click)="reset()">Annuler</button> }
          </div>
        </form>
      </mat-card-content>
    </mat-card>

    <table mat-table [dataSource]="products()">
      <ng-container matColumnDef="id"><th mat-header-cell *matHeaderCellDef>#</th><td mat-cell *matCellDef="let p">{{ p.id }}</td></ng-container>
      <ng-container matColumnDef="name"><th mat-header-cell *matHeaderCellDef>Nom</th><td mat-cell *matCellDef="let p">{{ p.name }}</td></ng-container>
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
  `,
  styles: `
    .form { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .wide { grid-column: 1 / -1; }
    table { margin-top: 24px; }
  `,
})
export class AdminProducts {
  private readonly api = inject(ApiService);
  readonly columns = ['id', 'name', 'category', 'price', 'stock', 'actions'];
  readonly categories = toSignal(this.api.categories(), { initialValue: [] });
  readonly products = signal<Product[]>([]);
  readonly editingId = signal<number | null>(null);

  readonly form = inject(FormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    description: [''],
    price: [null as number | null, [Validators.required, Validators.min(0.01)]],
    stock: [0, [Validators.required, Validators.min(0)]],
    categoryId: [null as number | null, Validators.required],
  });

  constructor() {
    this.reload();
  }

  edit(p: Product): void {
    this.editingId.set(p.id);
    this.form.setValue({ name: p.name, description: p.description ?? '', price: p.price, stock: p.stock, categoryId: p.categoryId });
  }

  save(): void {
    const body = this.form.getRawValue() as ProductRequest;
    const id = this.editingId();
    const call = id ? this.api.updateProduct(id, body) : this.api.createProduct(body);
    call.subscribe(() => {
      this.reset();
      this.reload();
    });
  }

  remove(p: Product): void {
    if (confirm(`Supprimer « ${p.name} » ?`)) {
      this.api.deleteProduct(p.id).subscribe(() => this.reload());
    }
  }

  reset(): void {
    this.editingId.set(null);
    this.form.reset({ name: '', description: '', price: null, stock: 0, categoryId: null });
  }

  private reload(): void {
    this.api.searchProducts('', null, 0, 100).subscribe((page) => this.products.set(page.content));
  }
}
