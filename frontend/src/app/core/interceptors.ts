import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService, SILENT_ERRORS, isCredentialsEndpoint } from './auth.service';
import { ProblemDetail } from './models';

/*
 * ORDRE dans app.config.ts : [errorInterceptor, refreshInterceptor, authInterceptor]
 *
 *   requête : error ──► refresh ──► auth (ajoute le Bearer) ──► API
 *   réponse : API ──► auth ──► refresh (401 ? refresh + rejoue) ──► error (affiche) ──► composant
 *
 * - refresh est AVANT auth : la requête rejouée repasse par auth et reçoit le NOUVEAU token.
 * - error est le plus EXTÉRIEUR : il ne voit que les erreurs définitives (après la tentative de refresh).
 */

/**
 * Ajoute "Authorization: Bearer <jwt>" sur chaque appel /api si l'utilisateur est connecté.
 * Jamais sur login/register/refresh/logout : Spring Security rejette (401) un Bearer invalide
 * MÊME sur une route publique, donc un access token expiré ferait échouer... le refresh lui-même.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).token();
  if (token && req.url.startsWith('/api') && !isCredentialsEndpoint(req.url)) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req);
};

/**
 * Access token expiré (401) : obtient une nouvelle paire via le refresh token, puis rejoue la
 * requête UNE fois. Si le refresh échoue, le 401 d'origine continue vers errorInterceptor.
 */
export const refreshInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || isCredentialsEndpoint(req.url) || !auth.canRefresh()) {
        return throwError(() => err);
      }
      return auth.refresh().pipe(
        catchError(() => throwError(() => err)), // refresh refusé → on remonte le 401 d'origine
        switchMap(() => next(req)),              // rejoue : authInterceptor mettra le nouveau token
      );
    }),
  );
};

/** Affiche les erreurs de l'API (format ProblemDetail) et gère la fin de session. */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const snackBar = inject(MatSnackBar);
  const auth = inject(AuthService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (req.context.get(SILENT_ERRORS)) {
        return throwError(() => err);
      }
      let message: string;
      if (err.status === 401 && !isCredentialsEndpoint(req.url)) {
        // Session terminée (token expiré ET refresh impossible) : on revient ici après reconnexion
        message = 'Votre session a expiré, veuillez vous reconnecter.';
        auth.logout(router.url);
      } else {
        message = messageFor(err);
      }
      snackBar.open(message, 'OK', { duration: 5000 });
      return throwError(() => err);
    }),
  );
};

/**
 * Le message du serveur s'il y en a un (ProblemDetail), sinon un message selon le code HTTP.
 * Spring Security renvoie 401/403 SANS corps : sans ce repli, l'utilisateur lirait "Erreur réseau".
 */
export function messageFor(err: HttpErrorResponse): string {
  const problem = typeof err.error === 'object' ? (err.error as ProblemDetail | null) : null;
  if (problem?.detail) return problem.detail;
  if (problem?.title) return problem.title;
  switch (err.status) {
    case 0: return 'Serveur injoignable. Vérifiez votre connexion.';
    case 401: return 'Identifiants invalides.';
    case 403: return "Vous n'avez pas les droits pour cette action.";
    case 404: return 'Ressource introuvable.';
    default: return err.status >= 500 ? 'Erreur du serveur, réessayez plus tard.' : 'Une erreur est survenue.';
  }
}
