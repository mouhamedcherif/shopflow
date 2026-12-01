import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** Ajoute "Authorization: Bearer <jwt>" sur chaque appel /api si l'utilisateur est connecté. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).token();
  if (token && req.url.startsWith('/api')) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req);
};

/** Affiche les erreurs de l'API (format ProblemDetail) et gère l'expiration de session. */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const snackBar = inject(MatSnackBar);
  const auth = inject(AuthService);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !req.url.includes('/api/auth/')) {
        auth.logout();
      }
      const message = err.error?.detail ?? err.error?.title ?? 'Erreur réseau, réessayez plus tard';
      snackBar.open(message, 'OK', { duration: 5000 });
      return throwError(() => err);
    }),
  );
};
