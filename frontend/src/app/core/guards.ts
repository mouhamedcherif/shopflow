import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Guards fonctionnels : protègent les routes côté UI (la vraie sécurité reste côté API). */
export const authGuard: CanActivateFn = (_route, state) =>
  inject(AuthService).isLoggedIn() ||
  inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

/**
 * canMatch (et non canActivate) : si la route ne "matche" pas, son loadChildren n'est JAMAIS
 * appelé, donc un client ne télécharge rien du code admin, pas même la table de ses routes.
 * Avec canActivate, Angular télécharge loadChildren AVANT d'exécuter le guard.
 *
 * canMatch s'exécute avant tout canActivate : il gère donc lui-même le visiteur non connecté
 * (vers /login, avec retour prévu) et le client connecté (vers l'accueil).
 */
export const adminGuard: CanMatchFn = (_route, segments) => {
  const auth = inject(AuthService);
  if (auth.isAdmin()) return true;
  const router = inject(Router);
  if (!auth.isLoggedIn()) {
    const returnUrl = '/' + segments.map((s) => s.path).join('/');
    return router.createUrlTree(['/login'], { queryParams: { returnUrl } });
  }
  return router.createUrlTree(['/']);
};
