import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Order, OrderStatus, Page } from '../../core/models';
import { AdminOrders } from './admin-orders';

const order: Order = {
  id: 2, customerEmail: 'alice@test.com', status: 'CREATED', total: 238, createdAt: '2026-12-02T10:00:00Z', lines: [],
};

describe('AdminOrders', () => {
  let updates: { id: number; status: OrderStatus }[];
  let loads: number;
  let dialogAnswer: unknown;
  let dialogOpened: number;
  let updateReply: () => Observable<Order>;

  async function setup() {
    updates = [];
    loads = 0;
    dialogOpened = 0;
    const api = {
      allOrders: () => {
        loads++;
        const page: Page<Order> = { content: [order], page: { size: 20, number: 0, totalElements: 1, totalPages: 1 } };
        return of(page);
      },
      updateOrderStatus: (id: number, status: OrderStatus) => {
        updates.push({ id, status });
        return updateReply();
      },
    };
    const dialog = {
      open: () => {
        dialogOpened++;
        return { afterClosed: () => of(dialogAnswer) };
      },
    };
    TestBed.configureTestingModule({
      imports: [AdminOrders],
      providers: [{ provide: ApiService, useValue: api }, { provide: MatDialog, useValue: dialog }],
    });
    const fixture = TestBed.createComponent(AdminOrders);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  beforeEach(() => (updateReply = () => of(order)));

  it('passer à PAID : pas de confirmation, appel API puis rechargement', async () => {
    const cmp = await setup();
    cmp.changeStatus(order, 'PAID');
    expect(dialogOpened).toBe(0);
    expect(updates).toEqual([{ id: 2, status: 'PAID' }]);
    expect(loads).toBe(2);
  });

  it('annuler : confirmation demandée ; si l’admin renonce, aucun appel et la liste est rechargée', async () => {
    dialogAnswer = false; // "Retour", Échap ou clic hors de la boîte
    const cmp = await setup();
    cmp.changeStatus(order, 'CANCELLED');
    expect(dialogOpened).toBe(1);
    expect(updates).toEqual([]);
    expect(loads).toBe(2); // le mat-select revient au vrai statut
  });

  it('annuler confirmé : l’appel part', async () => {
    dialogAnswer = true;
    const cmp = await setup();
    cmp.changeStatus(order, 'CANCELLED');
    expect(updates).toEqual([{ id: 2, status: 'CANCELLED' }]);
  });

  it('transition refusée par le serveur (409) : la liste est rechargée quand même', async () => {
    updateReply = () => throwError(() => new HttpErrorResponse({ status: 409 }));
    const cmp = await setup();
    cmp.changeStatus(order, 'PAID');
    expect(loads).toBe(2);
    expect(cmp.busy()).toBe(false);
  });
});
