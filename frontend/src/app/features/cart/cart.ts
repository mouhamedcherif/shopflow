import { CurrencyPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartStore } from '../../core/cart.store';

@Component({
  selector: 'app-cart',
  imports: [CurrencyPipe, RouterLink, MatTableModule, MatButtonModule, MatIconModule],
  template: `
    <h1>Mon panier</h1>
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
            <button mat-icon-button [disabled]="i.quantity >= i.product.stock"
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
      <button mat-flat-button (click)="checkout()" [disabled]="pending()">
        {{ auth.isLoggedIn() ? 'Valider la commande' : 'Se connecter pour commander' }}
      </button>
      <button mat-button (click)="cart.clear()">Vider le panier</button>
    }
  `,
})
export class Cart {
  protected readonly cart = inject(CartStore);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  readonly columns = ['name', 'price', 'qty', 'subtotal'];
  readonly pending = signal(false);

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
      error: () => this.pending.set(false),
    });
  }
}
