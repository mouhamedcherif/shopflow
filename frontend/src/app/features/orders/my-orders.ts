import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { ApiService } from '../../core/api.service';
import { Order } from '../../core/models';

@Component({
  selector: 'app-my-orders',
  imports: [CurrencyPipe, DatePipe, MatCardModule, MatButtonModule, MatChipsModule],
  template: `
    <h1>Mes commandes</h1>
    @for (o of orders(); track o.id) {
      <mat-card appearance="outlined" class="order">
        <mat-card-header>
          <mat-card-title>Commande n°{{ o.id }} — {{ o.total | currency: 'EUR' }}</mat-card-title>
          <mat-card-subtitle>{{ o.createdAt | date: 'short' }} · <strong>{{ o.status }}</strong></mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          <ul>
            @for (l of o.lines; track l.productId) {
              <li>{{ l.quantity }} × {{ l.productName }} ({{ l.unitPrice | currency: 'EUR' }})</li>
            }
          </ul>
        </mat-card-content>
        @if (o.status === 'CREATED') {
          <mat-card-actions><button mat-button (click)="cancel(o)">Annuler</button></mat-card-actions>
        }
      </mat-card>
    } @empty {
      <p>Vous n'avez pas encore passé de commande.</p>
    }
  `,
  styles: `.order { margin-bottom: 12px; }`,
})
export class MyOrders {
  private readonly api = inject(ApiService);
  readonly orders = signal<Order[]>([]);

  constructor() {
    this.reload();
  }

  cancel(o: Order): void {
    this.api.cancelOrder(o.id).subscribe(() => this.reload());
  }

  private reload(): void {
    this.api.myOrders().subscribe((orders) => this.orders.set(orders));
  }
}
