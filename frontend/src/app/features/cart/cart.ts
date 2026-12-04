import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartChange, CartStore, MAX_QUANTITY_PER_LINE } from '../../core/cart.store';
import { Product } from '../../core/models';

@Component({
  selector: 'app-cart',
  imports: [CurrencyPipe, RouterLink, MatTableModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <h1>Mon panier</h1>

    @if (changes().length) {
      <div class="notice" role="status">
        <strong>Votre panier a été mis à jour :</strong>
        <ul>
          @for (c of changes(); track $index) {
            <li>
              @switch (c.kind) {
                @case ('removed') { « {{ c.name }} » n'est plus disponible et a été retiré. }
                @case ('price') {
                  Le prix de « {{ c.name }} » est passé de {{ c.oldPrice | currency: 'EUR' }} à {{ c.newPrice | currency: 'EUR' }}.
                }
                @case ('quantity') {
                  Il ne reste que {{ c.newQuantity }} « {{ c.name }} » disponible(s) : quantité ajustée.
                }
              }
            </li>
          }
        </ul>
      </div>
    }

    @if (syncing()) { <mat-progress-bar mode="indeterminate" /> }

    @if (cart.items().length === 0) {
      <p>Votre panier est vide. <a routerLink="/">Voir le catalogue</a></p>
    } @else {
      <table mat-table [dataSource]="cart.items()">
        <ng-container matColumnDef="name">
          <th mat-header-cell *matHeaderCellDef>Produit</th>
          <td mat-cell *matCellDef="let i">{{ i.product.name }}</td>
        </ng-container>
        <ng-container matColumnDef="price">
          <th mat-header-cell *matHeaderCellDef>Prix</th>
          <td mat-cell *matCellDef="let i">{{ i.product.price | currency: 'EUR' }}</td>
        </ng-container>
        <ng-container matColumnDef="qty">
          <th mat-header-cell *matHeaderCellDef>Quantité</th>
          <td mat-cell *matCellDef="let i">
            <button mat-icon-button (click)="cart.setQuantity(i.product.id, i.quantity - 1)" aria-label="Moins"><mat-icon>remove</mat-icon></button>
            {{ i.quantity }}
            <button mat-icon-button [disabled]="i.quantity >= i.product.stock || i.quantity >= maxPerLine"
                    (click)="cart.setQuantity(i.product.id, i.quantity + 1)" aria-label="Plus"><mat-icon>add</mat-icon></button>
          </td>
        </ng-container>
        <ng-container matColumnDef="subtotal">
          <th mat-header-cell *matHeaderCellDef>Sous-total</th>
          <td mat-cell *matCellDef="let i">{{ i.product.price * i.quantity | currency: 'EUR' }}</td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns"></tr>
      </table>

      <h2>Total : {{ cart.total() | currency: 'EUR' }}</h2>
      <!-- Désactivé pendant la vérification : on ne valide jamais un panier aux prix non vérifiés -->
      <button mat-flat-button (click)="checkout()" [disabled]="pending() || syncing()">
        {{ auth.isLoggedIn() ? 'Valider la commande' : 'Se connecter pour commander' }}
      </button>
      <button mat-button (click)="cart.clear()">Vider le panier</button>
    }
  `,
  styles: `
    .notice {
      padding: 12px 16px; margin-bottom: 16px; border-radius: 8px;
      background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container);
    }
    .notice ul { margin: 8px 0 0; }
  `,
})
export class Cart {
  protected readonly cart = inject(CartStore);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly columns = ['name', 'price', 'qty', 'subtotal'];
  readonly maxPerLine = MAX_QUANTITY_PER_LINE;
  readonly pending = signal(false);
  readonly syncing = signal(false);
  readonly changes = signal<CartChange[]>([]);

  constructor() {
    // Le panier garde une COPIE des produits (prix, stock) faite au moment de l'ajout, parfois
    // il y a des jours. On la compare au serveur à chaque ouverture de la page.
    this.refresh();
  }

  checkout(): void {
    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: '/cart' } });
      return;
    }
    const items = this.cart.items().map((i) => ({ productId: i.product.id, quantity: i.quantity }));
    this.pending.set(true);
    this.api.placeOrder(items).subscribe({
      next: (order) => {
        this.cart.clear();
        this.snackBar.open(`Commande n°${order.id} enregistrée !`, 'OK', { duration: 4000 });
        this.router.navigate(['/orders']);
      },
      error: (err: HttpErrorResponse) => {
        this.pending.set(false);
        // 409 (stock insuffisant) ou 404 (produit supprimé) : le panier n'est plus à jour
        if (err.status === 409 || err.status === 404) this.refresh();
      },
    });
  }

  /** Relit chaque produit du panier auprès de l'API, puis met le panier à jour (CartStore.sync). */
  private refresh(): void {
    const ids = this.cart.items().map((i) => i.product.id);
    if (ids.length === 0) return;
    this.syncing.set(true);
    forkJoin(
      ids.map((id) =>
        this.api.getProduct(id, true).pipe(
          map((p): [number, Product | null | undefined] => [id, p]),
          // 404 = produit supprimé (null) ; autre erreur = impossible de vérifier (undefined : ligne gardée)
          catchError((err: HttpErrorResponse) =>
            of<[number, Product | null | undefined]>([id, err.status === 404 ? null : undefined]),
          ),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((results) => {
        const fresh = new Map<number, Product | null>();
        for (const [id, product] of results) {
          if (product !== undefined) fresh.set(id, product);
        }
        this.changes.set(this.cart.sync(fresh));
        this.syncing.set(false);
      });
  }
}
