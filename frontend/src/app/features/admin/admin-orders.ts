import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ApiService } from '../../core/api.service';
import { Order, OrderStatus } from '../../core/models';

/** Transitions autorisées : miroir de OrderStatus.allowedNext() côté Java. */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  CREATED: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

@Component({
  selector: 'app-admin-orders',
  imports: [CurrencyPipe, DatePipe, MatTableModule, MatSelectModule, MatFormFieldModule, MatPaginatorModule],
  template: `
    <h1>Administration — Commandes</h1>
    <table mat-table [dataSource]="orders()">
      <ng-container matColumnDef="id"><th mat-header-cell *matHeaderCellDef>#</th><td mat-cell *matCellDef="let o">{{ o.id }}</td></ng-container>
      <ng-container matColumnDef="customer"><th mat-header-cell *matHeaderCellDef>Client</th><td mat-cell *matCellDef="let o">{{ o.customerEmail }}</td></ng-container>
      <ng-container matColumnDef="date"><th mat-header-cell *matHeaderCellDef>Date</th><td mat-cell *matCellDef="let o">{{ o.createdAt | date: 'short' }}</td></ng-container>
      <ng-container matColumnDef="total"><th mat-header-cell *matHeaderCellDef>Total</th><td mat-cell *matCellDef="let o">{{ o.total | currency: 'EUR' }}</td></ng-container>
      <ng-container matColumnDef="status">
        <th mat-header-cell *matHeaderCellDef>Statut</th>
        <td mat-cell *matCellDef="let o">
          @if (next(o.status).length) {
            <mat-select [placeholder]="o.status" (selectionChange)="changeStatus(o, $event.value)">
              @for (s of next(o.status); track s) { <mat-option [value]="s">→ {{ s }}</mat-option> }
            </mat-select>
          } @else { {{ o.status }} }
        </td>
      </ng-container>
      <tr mat-header-row *matHeaderRowDef="columns"></tr>
      <tr mat-row *matRowDef="let row; columns: columns"></tr>
    </table>
    <mat-paginator [length]="total()" [pageSize]="20" [hidePageSize]="true" (page)="load($event.pageIndex)" />
  `,
})
export class AdminOrders {
  private readonly api = inject(ApiService);
  readonly columns = ['id', 'customer', 'date', 'total', 'status'];
  readonly orders = signal<Order[]>([]);
  readonly total = signal(0);
  private pageIndex = 0;

  constructor() {
    this.load(0);
  }

  next(status: OrderStatus): OrderStatus[] {
    return NEXT[status];
  }

  changeStatus(o: Order, status: OrderStatus): void {
    this.api.updateOrderStatus(o.id, status).subscribe(() => this.load(this.pageIndex));
  }

  load(page: number): void {
    this.pageIndex = page;
    this.api.allOrders(page).subscribe((p) => {
      this.orders.set(p.content);
      this.total.set(p.page.totalElements);
    });
  }
}
