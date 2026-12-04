import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from './app.routes';

const user = (role: 'CUSTOMER' | 'ADMIN') => ({ id: 1, email: 'x@test.com', fullName: 'X', role });

/** Navigue avec la VRAIE table de routes, pour un visiteur donné. */
async function navigateAs(role: 'ANONYMOUS' | 'CUSTOMER' | 'ADMIN', url: string): Promise<string> {
  sessionStorage.clear();
  if (role !== 'ANONYMOUS') {
    sessionStorage.setItem('shopflow.session', JSON.stringify({
      token: 't', refreshToken: 'r', user: user(role), expiresAt: Date.now() + 60_000,
    }));
  }
  TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()] });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  return router.url;
}

describe('Routes et guards', () => {
  afterEach(() => sessionStorage.clear());

  it('visiteur non connecté sur /admin/orders : connexion, puis retour prévu vers la page demandée', async () => {
    expect(await navigateAs('ANONYMOUS', '/admin/orders')).toBe('/login?returnUrl=%2Fadmin%2Forders');
  });

  it('client connecté sur /admin : renvoyé à l’accueil (et rien du code admin téléchargé : canMatch)', async () => {
    expect(await navigateAs('CUSTOMER', '/admin/orders')).toBe('/');
  });

  it('admin sur /admin : redirigé vers /admin/products', async () => {
    expect(await navigateAs('ADMIN', '/admin')).toBe('/admin/products');
  });

  it('visiteur non connecté sur /orders : connexion avec returnUrl (authGuard)', async () => {
    expect(await navigateAs('ANONYMOUS', '/orders')).toBe('/login?returnUrl=%2Forders');
  });

  it('URL inconnue : retour au catalogue', async () => {
    expect(await navigateAs('CUSTOMER', '/nimporte/quoi')).toBe('/');
  });
});
