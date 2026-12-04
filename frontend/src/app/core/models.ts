// Types TypeScript qui reflètent exactement les DTO (records) du backend Java.

export type Role = 'CUSTOMER' | 'ADMIN';
export type OrderStatus = 'CREATED' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: Role;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  /** Usage unique, à échanger sur POST /api/auth/refresh (pas encore exploité par le front). */
  refreshToken: string;
  user: User;
}

/** Format d'erreur de l'API (RFC 7807), produit par GlobalExceptionHandler côté Java. */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  /** Présent sur les erreurs de validation (400) : champ → message. */
  errors?: Record<string, string>;
}

export interface Category {
  id: number;
  name: string;
}

export interface Product {
  id: number;
  name: string;
  sku: string;
  description: string | null;
  price: number;
  stock: number;
  categoryId: number;
  categoryName: string;
  /** Verrouillage optimiste : à renvoyer tel quel dans ProductRequest pour une modification. */
  version: number;
}

export interface ProductRequest {
  name: string;
  sku: string;
  description: string | null;
  price: number;
  stock: number;
  categoryId: number;
  /** null pour une création ; version lue (Product.version) pour une modification. */
  version: number | null;
}

/** Format de pagination renvoyé par Spring (PagedModel). */
export interface Page<T> {
  content: T[];
  page: { size: number; number: number; totalElements: number; totalPages: number };
}

export interface OrderLine {
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface Order {
  id: number;
  customerEmail: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
  lines: OrderLine[];
}

export interface CartItem {
  product: Product;
  quantity: number;
}
