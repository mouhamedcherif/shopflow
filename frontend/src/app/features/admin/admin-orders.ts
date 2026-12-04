import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { finalize, map, of, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Order, OrderStatus } from '../../core/models';
import { confirmAction } from '../../shared/confirm-dialog';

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
            <mat-select [placeholder]="o.status" [disabled]="busy()" (selectionChange)="changeStatus(o, $event.value)">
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
  private readonly dialog = inject(MatDialog);
  readonly columns = ['id', 'customer', 'date', 'total', 'status'];
  readonly orders = signal<Order[]>([]);
  readonly total = signal(0);
  readonly busy = signal(false);
  private pageIndex = 0;

  constructor() {
    this.load(0);
  }

  next(status: OrderStatus): OrderStatus[] {
    return NEXT[status];
  }

  /**
   * L'annulation est irréversible (et remet le stock en place) : on demande confirmation.
   * Dans TOUS les cas (succès, refus du serveur, renoncement), on recharge la liste : le
   * mat-select affiche sinon le statut choisi, même si le serveur l'a refusé.
   */
  changeStatus(o: Order, status: OrderStatus): void {
    const confirmed$ = status === 'CANCELLED'
      ? confirmAction(this.dialog, {
          title: `Annuler la commande n°${o.id} ?`,
          message: `La commande de ${o.customerEmail} sera annulée et les articles remis en stock. Cette action est définitive.`,
          confirm: 'Annuler la commande',
        })
      : of(true);
    this.busy.set(true);
    confirmed$
      .pipe(
        switchMap((ok) => (ok ? this.api.updateOrderStatus(o.id, status).pipe(map(() => true)) : of(false))),
        finalize(() => {
          this.busy.set(false);
          this.load(this.pageIndex);
        }),
      )
      .subscribe({ error: () => undefined }); // l'erreur est déjà affichée par errorInterceptor
  }

  load(page: number): void {
    this.pageIndex = page;
    this.api.allOrders(page).subscribe((p) => {
      this.orders.set(p.content);
      this.total.set(p.page.totalElements);
    });
  }
}
