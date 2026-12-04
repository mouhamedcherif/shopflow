import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { ApplicationConfig, DEFAULT_CURRENCY_CODE, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor, errorInterceptor, refreshInterceptor } from './core/interceptors';

registerLocaleData(localeFr); // formats français : 1 499,00 €, dates jj/mm/aaaa

/**
 * Configuration globale (remplace l'ancien AppModule).
 * Angular 21+ est "zoneless" par défaut : la détection de changements est pilotée par les signals.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // L'ordre compte : voir le schéma en tête de core/interceptors.ts
    provideHttpClient(withInterceptors([errorInterceptor, refreshInterceptor, authInterceptor])),
    { provide: LOCALE_ID, useValue: 'fr-FR' },
    { provide: DEFAULT_CURRENCY_CODE, useValue: 'EUR' },
  ],
};
