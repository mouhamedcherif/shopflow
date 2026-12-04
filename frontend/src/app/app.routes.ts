import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/guards';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/catalog/product-list').then((m) => m.ProductList),
    title: 'ShopFlow — Catalogue',
  },
  { path: 'login', loadComponent: () => import('./features/auth/login').then((m) => m.Login), title: 'Connexion' },
  { path: 'register', loadComponent: () => import('./features/auth/register').then((m) => m.Register), title: 'Inscription' },
  { path: 'cart', loadComponent: () => import('./features/cart/cart').then((m) => m.Cart), title: 'Panier' },
  {
    path: 'orders',
    canActivate: [authGuard],
    loadComponent: () => import('./features/orders/my-orders').then((m) => m.MyOrders),
    title: 'Mes commandes',
  },
  // canMatch : un non-admin ne télécharge rien du code admin (voir core/guards.ts)
  { path: 'admin', canMatch: [adminGuard], loadChildren: () => import('./features/admin/admin.routes') },
  { path: '**', redirectTo: '' },
];
