import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { authInterceptor, errorInterceptor, refreshInterceptor } from './interceptors';
import { TokenResponse } from './models';

const user = { id: 2, email: 'demo@test.com', fullName: 'Demo', role: 'CUSTOMER' as const };

function tokens(access: string, refresh: string): TokenResponse {
  return { accessToken: access, tokenType: 'Bearer', expiresIn: 900, refreshToken: refresh, user };
}

describe('Intercepteurs (auth + refresh + erreurs)', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let snack: { open: ReturnType<typeof vi.fn> };
  let router: Router;

  beforeEach(() => {
    // Session existante : access token "a1" (expiré côté serveur), refresh token "r1"
    sessionStorage.setItem('shopflow.session', JSON.stringify({
      token: 'a1', refreshToken: 'r1', user, expiresAt: Date.now() + 60_000,
    }));
    snack = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor, refreshInterceptor, authInterceptor])),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: snack },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    backend.verify(); // aucune requête inattendue
    sessionStorage.clear();
  });

  it('401 simultanés : UN SEUL refresh, puis chaque requête est rejouée avec le nouveau token', () => {
    const results: unknown[] = [];
    http.get('/api/orders').subscribe((r) => results.push(r));
    http.get('/api/auth/me').subscribe((r) => results.push(r));

    // Les deux partent avec l'ancien token et reçoivent 401
    for (const url of ['/api/orders', '/api/auth/me']) {
      const req = backend.expectOne(url);
      expect(req.request.headers.get('Authorization')).toBe('Bearer a1');
      req.flush(null, { status: 401, statusText: 'Unauthorized' });
    }

    // Un seul appel /refresh (single-flight), SANS en-tête Authorization
    const refresh = backend.expectOne('/api/auth/refresh');
    expect(refresh.request.body).toEqual({ refreshToken: 'r1' });
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    refresh.flush(tokens('a2', 'r2'));

    // Les deux requêtes sont rejouées avec le nouveau token
    for (const url of ['/api/orders', '/api/auth/me']) {
      const retry = backend.expectOne(url);
      expect(retry.request.headers.get('Authorization')).toBe('Bearer a2');
      retry.flush({ ok: url });
    }
    expect(results).toHaveLength(2);
    expect(snack.open).not.toHaveBeenCalled(); // transparent pour l'utilisateur
  });

  it('refresh refusé : déconnexion, retour prévu vers la page courante, un seul message', () => {
    vi.spyOn(router, 'url', 'get').mockReturnValue('/orders');
    http.get('/api/orders').subscribe({ error: () => undefined });

    backend.expectOne('/api/orders').flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/auth/refresh').flush(
      { title: 'Authentification échouée', detail: 'Refresh token expiré' },
      { status: 401, statusText: 'Unauthorized' },
    );
    // logout() révoque le refresh token côté serveur
    backend.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });

    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/orders' } });
    expect(snack.open).toHaveBeenCalledTimes(1);
    expect(snack.open.mock.calls[0][0]).toBe('Votre session a expiré, veuillez vous reconnecter.');
  });

  it('403 sans corps (Spring Security) : message explicite au lieu de « Erreur réseau »', () => {
    http.get('/api/admin/orders').subscribe({ error: () => undefined });
    backend.expectOne('/api/admin/orders').flush(null, { status: 403, statusText: 'Forbidden' });
    expect(snack.open.mock.calls[0][0]).toBe("Vous n'avez pas les droits pour cette action.");
  });

  it('serveur injoignable (status 0)', () => {
    http.get('/api/products').subscribe({ error: () => undefined });
    backend.expectOne('/api/products').error(new ProgressEvent('error'), { status: 0 });
    expect(snack.open.mock.calls[0][0]).toBe('Serveur injoignable. Vérifiez votre connexion.');
  });

  it('mauvais mot de passe : affiche le detail du serveur, sans refresh ni déconnexion', () => {
    http.post('/api/auth/login', {}).subscribe({ error: () => undefined });
    const login = backend.expectOne('/api/auth/login');
    expect(login.request.headers.has('Authorization')).toBe(false);
    login.flush({ title: 'Authentification échouée', detail: 'Identifiants invalides' },
      { status: 401, statusText: 'Unauthorized' });
    expect(snack.open.mock.calls[0][0]).toBe('Identifiants invalides');
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
