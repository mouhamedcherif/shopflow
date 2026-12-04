import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, finalize, map, shareReplay, tap, throwError } from 'rxjs';
import { TokenResponse, User } from './models';

const STORAGE_KEY = 'shopflow.session';

/** Marque une requête dont les erreurs ne doivent pas être affichées (voir errorInterceptor). */
export const SILENT_ERRORS = new HttpContextToken<boolean>(() => false);

/** Endpoints où un 401 signifie "identifiants refusés", pas "session expirée". */
export function isCredentialsEndpoint(url: string): boolean {
  return /\/api\/auth\/(login|register|refresh|logout)$/.test(url);
}

interface Session {
  token: string;
  refreshToken: string | null;
  user: User;
  expiresAt: number;
}

/**
 * État d'authentification exposé sous forme de signals.
 * La session est gardée en sessionStorage (effacée à la fermeture de l'onglet).
 *
 * Refresh token : l'access token (JWT) est court ; quand il expire, refreshInterceptor appelle
 * refresh() pour obtenir une nouvelle paire, sans redemander le mot de passe.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly session = signal<Session | null>(this.restore());
  /** Refresh en cours, partagé par toutes les requêtes qui reçoivent un 401 en même temps. */
  private refreshing$: Observable<string> | null = null;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  readonly isLoggedIn = computed(() => this.session() !== null);
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

  login(email: string, password: string): Observable<TokenResponse> {
    return this.http
      .post<TokenResponse>('/api/auth/login', { email, password })
      .pipe(tap((res) => this.store(res)));
  }

  register(fullName: string, email: string, password: string): Observable<TokenResponse> {
    return this.http
      .post<TokenResponse>('/api/auth/register', { fullName, email, password })
      .pipe(tap((res) => this.store(res)));
  }

  canRefresh(): boolean {
    return !!this.session()?.refreshToken;
  }

  /**
   * Échange le refresh token contre une nouvelle paire et renvoie le nouvel access token.
   *
   * SINGLE-FLIGHT : si 3 requêtes reçoivent un 401 en même temps, elles partagent le MÊME appel
   * /refresh. Sans cela, le 2e appel présenterait un refresh token déjà consommé, et le serveur
   * (détection de réutilisation) révoquerait toute la session.
   */
  refresh(): Observable<string> {
    const refreshToken = this.session()?.refreshToken;
    if (!refreshToken) {
      return throwError(() => new Error('Aucun refresh token'));
    }
    this.refreshing$ ??= this.http
      // SILENT : si le refresh échoue, c'est la requête d'origine qui affichera "session expirée"
      .post<TokenResponse>('/api/auth/refresh', { refreshToken }, { context: new HttpContext().set(SILENT_ERRORS, true) })
      .pipe(
        tap((res) => this.store(res)),
        map((res) => res.accessToken),
        finalize(() => (this.refreshing$ = null)),
        shareReplay(1),
      );
    return this.refreshing$;
  }

  /**
   * Déconnexion : révoque le refresh token côté serveur (sans attendre la réponse), vide la
   * session et renvoie vers /login. returnUrl permet de revenir à la page après reconnexion.
   */
  logout(returnUrl?: string): void {
    const refreshToken = this.session()?.refreshToken;
    if (refreshToken) {
      this.http
        .post('/api/auth/logout', { refreshToken }, { context: new HttpContext().set(SILENT_ERRORS, true) })
        .subscribe({ error: () => undefined }); // au pire, le token expirera seul
    }
    sessionStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
    this.refreshing$ = null;
    const keepReturnUrl = returnUrl && !returnUrl.startsWith('/login');
    this.router.navigate(['/login'], keepReturnUrl ? { queryParams: { returnUrl } } : {});
  }

  private store(res: TokenResponse): void {
    const session: Session = {
      token: res.accessToken,
      refreshToken: res.refreshToken ?? null,
      user: res.user,
      expiresAt: Date.now() + res.expiresIn * 1000,
    };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    this.session.set(session);
  }

  private restore(): Session | null {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      // Access token expiré mais refresh token présent : la session reste ouverte, le premier
      // appel API déclenchera un refresh. Sans refresh token, la session est perdue.
      return s.expiresAt > Date.now() || s.refreshToken ? s : null;
    } catch {
      return null;
    }
  }
}
