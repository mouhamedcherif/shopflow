import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { SILENT_ERRORS } from './auth.service';
import { Category, Order, OrderStatus, Page, Product, ProductRequest } from './models';

/** Toutes les URL sont relatives (/api/...) : le même build fonctionne partout. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // ----- Catalogue -----
  searchProducts(q: string, categoryId: number | null, page = 0, size = 12): Observable<Page<Product>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (q) params = params.set('q', q);
    if (categoryId) params = params.set('categoryId', categoryId);
    return this.http.get<Page<Product>>('/api/products', { params });
  }

  /** silent : les erreurs (ex. 404 produit supprimé) sont gérées par l'appelant, pas de snackbar. */
  getProduct(id: number, silent = false): Observable<Product> {
    return this.http.get<Product>(`/api/products/${id}`, { context: new HttpContext().set(SILENT_ERRORS, silent) });
  }

  categories(): Observable<Category[]> {
    return this.http.get<Category[]>('/api/categories');
  }

  createProduct(body: ProductRequest): Observable<Product> {
    return this.http.post<Product>('/api/admin/products', body);
  }

  updateProduct(id: number, body: ProductRequest): Observable<Product> {
    return this.http.put<Product>(`/api/admin/products/${id}`, body);
  }

  deleteProduct(id: number): Observable<void> {
    return this.http.delete<void>(`/api/admin/products/${id}`);
  }

  // ----- Commandes -----
  placeOrder(items: { productId: number; quantity: number }[]): Observable<Order> {
    return this.http.post<Order>('/api/orders', { items });
  }

  myOrders(): Observable<Order[]> {
    return this.http.get<Order[]>('/api/orders');
  }

  cancelOrder(id: number): Observable<Order> {
    return this.http.post<Order>(`/api/orders/${id}/cancel`, {});
  }

  allOrders(page = 0, size = 20): Observable<Page<Order>> {
    return this.http.get<Page<Order>>('/api/admin/orders', { params: { page, size } });
  }

  updateOrderStatus(id: number, status: OrderStatus): Observable<Order> {
    return this.http.patch<Order>(`/api/admin/orders/${id}/status`, { status });
  }
}
