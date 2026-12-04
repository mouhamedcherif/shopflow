import { Routes } from '@angular/router';

/** Routes chargées à la demande (lazy loading) : code admin absent du bundle initial. */
export default [
  { path: '', pathMatch: 'full', redirectTo: 'products' },
  { path: 'products', loadComponent: () => import('./admin-products').then((m) => m.AdminProducts), title: 'Admin — Produits' },
  { path: 'orders', loadComponent: () => import('./admin-orders').then((m) => m.AdminOrders), title: 'Admin — Commandes' },
] satisfies Routes;
