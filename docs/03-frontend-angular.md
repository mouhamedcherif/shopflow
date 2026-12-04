# 03 — Frontend : Angular moderne (standalone, signals, RxJS, Material)

**Objectif :** construire l'interface : catalogue avec recherche, panier, connexion, commandes et back-office admin.
**Code :** dossier [`frontend/`](../frontend).

---

## 1. Rôle des outils

| Outil | Rôle |
|---|---|
| **Angular** | Framework pour construire des applications web d'une seule page (SPA) en TypeScript |
| **TypeScript** | JavaScript + types : les erreurs sont détectées à la compilation |
| **Angular CLI** (`ng`) | Génère le projet, lance le serveur de dev, compile, teste |
| **Signals** | État réactif : quand une valeur change, l'écran se met à jour automatiquement |
| **RxJS** | Programmation réactive pour les flux asynchrones (requêtes HTTP, saisie clavier) |
| **Angular Material** | Bibliothèque de composants UI (boutons, tableaux, formulaires) conforme Material Design 3 |
| **Vitest** | Lanceur de tests unitaires (par défaut depuis Angular 21) |

**Les nouveautés à connaître (Angular 17+) :**
- **Standalone components** : plus de `NgModule`. Chaque composant déclare ses `imports`.
- **Signals** : `signal()`, `computed()`, `effect()`.
- **Zoneless** (par défaut depuis Angular 21) : plus de `zone.js`, la mise à jour de l'écran est
  déclenchée par les signals et les événements. C'est plus rapide.
- **Nouveau contrôle de flux** dans les templates : `@if`, `@for`, `@empty` (remplacent `*ngIf`/`*ngFor`).
- **`inject()`** plutôt que l'injection par constructeur.

---

## 2. Étape 1 — Créer le projet

Depuis la racine `shopflow/` :

```bash
npx @angular/cli@22 new frontend --style=scss --ssr=false --routing --skip-git
```
| Élément | Signification |
|---|---|
| `npx` | Exécute un paquet npm sans l'installer globalement |
| `@angular/cli@22` | Le CLI Angular, version 22 |
| `new frontend` | Crée le projet dans le dossier `frontend/` |
| `--style=scss` | Styles en SCSS (CSS avec variables et imbrication) |
| `--ssr=false` | Pas de rendu serveur (inutile pour un back-office) |
| `--routing` | Active le routeur |
| `--skip-git` | Pas de nouveau dépôt Git (on est déjà dans un dépôt) |

Le CLI installe les dépendances (`node_modules/`, à ne jamais commiter).

```bash
cd frontend
```
```bash
npx ng add @angular/material
```
`ng add` installe une bibliothèque **et** la configure : le thème est ajouté à `styles.scss`, les
polices Roboto et Material Icons sont ajoutées à `index.html`.

---

## 3. Étape 2 — Structure du code

```
src/app/
├── app.ts / app.html / app.scss   # composant racine : barre de navigation + <router-outlet>
├── app.config.ts                  # configuration globale (HTTP, routeur, locale fr-FR)
├── app.routes.ts                  # table de routage
├── core/                          # code transverse (singletons)
│   ├── models.ts                  #   interfaces TypeScript = DTO du backend
│   ├── auth.service.ts            #   session utilisateur (signals)
│   ├── api.service.ts             #   tous les appels HTTP
│   ├── cart.store.ts              #   panier (signals + localStorage)
│   ├── interceptors.ts            #   ajout du JWT + gestion des erreurs
│   └── guards.ts                  #   protection des routes
└── features/                      # un dossier par écran
    ├── catalog/product-list.ts
    ├── auth/login.ts, register.ts
    ├── cart/cart.ts
    ├── orders/my-orders.ts
    └── admin/admin-products.ts, admin-orders.ts, admin.routes.ts
```

---

## 4. Étape 3 — Les modèles TypeScript

[`core/models.ts`](../frontend/src/app/core/models.ts) reproduit les `record` Java :

```typescript
export interface Product {
  id: number; name: string; price: number; stock: number;
  categoryId: number; categoryName: string; description: string | null;
}
```
Grâce aux types, `product.prix` (au lieu de `price`) est une **erreur de compilation**, pas un bug en production.

---

## 5. Étape 4 — La configuration globale

[`app.config.ts`](../frontend/src/app/app.config.ts) :

```typescript
providers: [
  provideRouter(routes, withComponentInputBinding()),
  provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
  { provide: LOCALE_ID, useValue: 'fr-FR' },
]
```
- `provideHttpClient` active le client HTTP, avec deux **intercepteurs fonctionnels**.
- `LOCALE_ID: 'fr-FR'` + `registerLocaleData(localeFr)` : prix affichés `1 499,00 €`.

---

## 6. Étape 5 — L'authentification côté front

[`core/auth.service.ts`](../frontend/src/app/core/auth.service.ts)

```typescript
private readonly session = signal<Session | null>(this.restore());
readonly user = computed(() => this.session()?.user ?? null);
readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

login(email: string, password: string) {
  return this.http.post<TokenResponse>('/api/auth/login', { email, password })
    .pipe(tap((res) => this.store(res)));
}
```
- `signal()` : valeur réactive modifiable. `computed()` : valeur **dérivée** recalculée
  automatiquement. Tout template qui lit `auth.isAdmin()` se met à jour à la connexion.
- `tap()` (RxJS) : effet de bord (stocker la session) sans modifier la réponse.
- Le token est gardé en `sessionStorage` (effacé à la fermeture de l'onglet).

**Les intercepteurs** — [`core/interceptors.ts`](../frontend/src/app/core/interceptors.ts) :
- `authInterceptor` ajoute `Authorization: Bearer <token>` à chaque appel `/api`.
  Aucun service n'a besoin d'y penser. **Sauf** sur login/register/refresh/logout : Spring Security
  rejette un Bearer invalide même sur une route publique, donc un token expiré ferait échouer le refresh.
- `refreshInterceptor` : sur un 401, échange le refresh token contre une nouvelle paire
  (`POST /api/auth/refresh`) et **rejoue** la requête. L'utilisateur ne voit rien. Si plusieurs
  requêtes échouent en même temps, elles partagent **un seul** appel de refresh (`shareReplay`) :
  le serveur révoque la session si un refresh token est présenté deux fois.
- `errorInterceptor` affiche le `detail` du ProblemDetail dans une *snackbar*. Si la réponse n'a
  pas de corps (les 401/403 de Spring Security), il affiche un message selon le code HTTP. Sur un
  401 définitif (refresh impossible), il déconnecte et renvoie vers `/login?returnUrl=<page>`.

L'**ordre** est `[errorInterceptor, refreshInterceptor, authInterceptor]` : la requête rejouée
repasse par `authInterceptor` (nouveau token), et `errorInterceptor` ne voit que les erreurs
définitives. Les tests sont dans [`interceptors.spec.ts`](../frontend/src/app/core/interceptors.spec.ts).

**Les guards** — [`core/guards.ts`](../frontend/src/app/core/guards.ts) : `authGuard` renvoie vers
`/login?returnUrl=...` ; `adminGuard` bloque `/admin` aux non-admins.

> ⚠️ Les guards ne sont **pas** de la sécurité : un utilisateur peut modifier le JavaScript de
> son navigateur. Ils améliorent l'ergonomie. **La vraie sécurité est dans l'API** (chapitre 02).

---

## 7. Étape 6 — Le catalogue : signals + RxJS

[`features/catalog/product-list.ts`](../frontend/src/app/features/catalog/product-list.ts) est le
composant le plus instructif :

```typescript
// 1. La saisie, "stabilisée"
private readonly query = toSignal(
  this.search.valueChanges.pipe(
    startWith(''),
    debounceTime(300),          // attend 300 ms sans frappe
    map((v) => v.trim()),
    distinctUntilChanged(),     // ignore si le texte n'a pas changé
  ), { initialValue: '' });

// 2. La page : modifiable, mais remise à 0 dès que le texte ou la catégorie change
readonly page = linkedSignal({ source: () => [this.query(), this.categoryId()], computation: () => 0 });

// 3. Tous les critères dans un signal calculé
private readonly criteria = computed(() => ({ q: this.query(), cat: this.categoryId(), page: this.page() }));

// 4. Signal → Observable → HTTP → Signal
readonly result = toSignal(
  toObservable(this.criteria).pipe(
    switchMap(({ q, cat, page }) => this.api.searchProducts(q, cat, page)),
  ), { initialValue: this.empty });
```

| Opérateur | Rôle | Sans lui... |
|---|---|---|
| `debounceTime(300)` | N'émet qu'après 300 ms de pause | Une requête HTTP par touche tapée |
| `distinctUntilChanged()` | Ignore les valeurs identiques | Requêtes inutiles |
| `switchMap` | **Annule** la requête précédente si une nouvelle arrive | Une vieille réponse lente pourrait écraser la plus récente |
| `catchError` | Remplace une erreur par une page vide **et lève un drapeau `error()`** | Le flux mourrait à la première erreur ; sans le drapeau, l'écran dirait « aucun produit » alors que l'API est en panne |
| `toSignal` / `toObservable` | Passerelles entre signals et RxJS | — |

**`linkedSignal`** (Angular 19+) : un signal **modifiable** (`page.set(2)` au clic sur la
pagination) mais **réinitialisé** quand sa source change. Remettre la page à 0 « à la main » à
chaque frappe serait un piège : la page change tout de suite, le texte seulement 300 ms plus tard,
d'où une requête inutile « page 0 + ancien texte ». Avec `linkedSignal`, les deux changent
ensemble : une seule requête (vérifié par [`product-list.spec.ts`](../frontend/src/app/features/catalog/product-list.spec.ts)).

**Les puces de catégorie** écoutent `(selectionChange)` et non `(click)` : au clavier
(Espace/Entrée), Material sélectionne la puce **sans** émettre de `click`. Le filtre ne suivrait
pas, et l'application serait inutilisable sans souris.

**Le template** utilise le nouveau contrôle de flux :
```html
@for (p of result().content; track p.id) {
  <mat-card>...</mat-card>
} @empty {
  <p>Aucun produit ne correspond à votre recherche.</p>
}
```
`track p.id` permet à Angular de réutiliser les éléments DOM existants au lieu de tout recréer.

---

## 8. Étape 7 — Le panier : un store à base de signals

[`core/cart.store.ts`](../frontend/src/app/core/cart.store.ts)

```typescript
private readonly _items = signal<CartItem[]>(this.load());
readonly items = this._items.asReadonly();      // lecture seule pour l'extérieur
readonly total = computed(() => this._items().reduce((s, i) => s + i.product.price * i.quantity, 0));

constructor() {
  effect(() => localStorage.setItem(CART_KEY, JSON.stringify(this._items())));  // persistance auto
}

add(product: Product) {
  this._items.update((items) => [...items, { product, quantity: 1 }]);  // nouveau tableau !
}
```
- **Encapsulation** : seul le store modifie `_items` ; les composants lisent `items`.
- **Immutabilité** : on crée toujours un nouveau tableau, ce qui rend le changement détectable et prévisible.
- `effect()` : réagit à chaque changement pour sauvegarder dans `localStorage`. Un `effect` sert
  aux effets de bord ; on ne l'utilise **pas** pour calculer un état (c'est le rôle de `computed`).

- **Les règles vivent dans le store** (stock, 100 articles maximum par ligne comme le `@Max(100)`
  de l'API) : un bouton désactivé dans un template n'est pas une garantie.
- **Ne jamais faire confiance au `localStorage`** : il a pu être modifié à la main ou écrit par une
  ancienne version. `load()` vérifie que c'est un tableau de lignes valides ; sinon, panier vide.
  Sans cela, un `{}` ferait planter la barre de navigation à **chaque** chargement.
- **Plusieurs onglets** : chacun a son propre signal. Le store écoute l'événement `storage` (émis
  vers les *autres* onglets) pour ne pas écraser un ajout fait ailleurs.
- **Le panier garde une copie des produits**, faite au moment de l'ajout, peut-être il y a des
  jours. Or c'est le **serveur** qui fixe le prix facturé. À l'ouverture de la page Panier,
  [`cart.ts`](../frontend/src/app/features/cart/cart.ts) relit chaque produit (`GET /api/products/{id}`)
  et `CartStore.sync()` met à jour prix et stock, retire les produits supprimés, puis **explique**
  chaque changement (« Le prix de … est passé de 349,00 € à 399,00 € »). La validation est
  désactivée pendant cette vérification, et relancée après un refus du serveur (409/404).

C'est un « mini NgRx » sans bibliothèque. Pour une très grosse application, on passerait à NgRx SignalStore.

---

## 9. Étape 8 — Formulaires réactifs et back-office

[`features/admin/admin-products.ts`](../frontend/src/app/features/admin/admin-products.ts)

```typescript
readonly form = inject(FormBuilder).nonNullable.group({
  name: ['', [Validators.required, Validators.maxLength(120)]],
  price: [null as number | null, [Validators.required, Validators.min(0.01)]],
  categoryId: [null as number | null, Validators.required],
});
```
- Les formulaires réactifs sont **typés** : `form.getRawValue().price` est un `number | null`.
  `nonNullable` : `reset()` revient aux valeurs initiales au lieu de `null`, donc `name` est
  bien un `string`. On construit la requête champ par champ, **sans** `as ProductRequest` : un
  `as` ferait taire le compilateur au lieu de vérifier.
- Les validations front (UX immédiate) **doublent** celles du back (sécurité réelle).
- Un signal `saving()` désactive « Enregistrer » pendant l'envoi (pas de double création).
- La liste est **paginée** : l'API plafonne à 100 éléments, le 101ᵉ produit serait invisible sinon.
- `mat-table`, `mat-select` et `mat-form-field` viennent d'Angular Material.

> ⚠️ **La mise à jour perdue.** L'admin ouvre un produit (stock 29), un client en achète 3
> (stock 26), l'admin change seulement le prix et enregistre : le formulaire renvoie stock = 29,
> les 3 ventes sont effacées. `@Version` ne protège pas ici : il ne couvre que la durée d'**une**
> transaction, pas les minutes passées sur un formulaire. D'où le **verrouillage optimiste long** :
> `ProductResponse` expose `version`, le formulaire la renvoie, et `CatalogService.updateProduct`
> répond **409** si elle a changé. Le front recharge alors les valeurs actuelles dans le formulaire.

[`admin-orders.ts`](../frontend/src/app/features/admin/admin-orders.ts) ne propose que les
transitions autorisées : c'est le miroir de `OrderStatus.allowedNext()` en Java. L'annulation
(définitive, elle remet le stock) passe par une boîte de confirmation
([`shared/confirm-dialog.ts`](../frontend/src/app/shared/confirm-dialog.ts)), et la liste est
rechargée même en cas d'échec : sinon le `mat-select` afficherait un statut que le serveur a refusé.

---

## 10. Étape 9 — Le routage et le lazy loading

[`app.routes.ts`](../frontend/src/app/app.routes.ts)

```typescript
{ path: 'orders', canActivate: [authGuard],
  loadComponent: () => import('./features/orders/my-orders').then((m) => m.MyOrders) },
{ path: 'admin', canMatch: [adminGuard],
  loadChildren: () => import('./features/admin/admin.routes') },
```
`loadComponent` / `loadChildren` + `import()` dynamique = **lazy loading** : le code d'un écran
n'est téléchargé que lorsqu'on y va. Un client ne télécharge jamais le code admin.

**`canMatch` et non `canActivate`** pour la zone admin. Avec `canActivate`, Angular télécharge
`loadChildren` **avant** d'exécuter le guard : un client qui tape `/admin` récupérait la table des
routes admin (chunk `admin-routes`), puis se voyait refuser l'accès. Avec `canMatch`, la route ne
« matche » pas et rien n'est téléchargé. Comme `canMatch` s'exécute avant tout `canActivate`,
`adminGuard` gère aussi le visiteur non connecté (→ `/login?returnUrl=...`). Les cas sont testés
dans [`app.routes.spec.ts`](../frontend/src/app/app.routes.spec.ts) avec la vraie table de routes.
Résultat : environ 130 Ko transférés au premier chargement.

---

## 11. Étape 10 — Lancer le front en développement

Le backend doit tourner (chapitre 02, `./mvnw spring-boot:run`).

```bash
npm start
```
- Lance `ng serve` : compile, démarre un serveur de dev sur http://localhost:4200 et recharge la
  page à chaque sauvegarde.
- Le fichier [`proxy.conf.json`](../frontend/proxy.conf.json) redirige `/api/*` vers
  `http://localhost:8080`. Le navigateur croit parler à une seule origine : **pas de problème
  CORS**, et le code utilise des URL relatives (`/api/...`) qui fonctionneront aussi derrière
  Nginx et Kubernetes.

Testez le parcours complet : recherche « clavier », ajout au panier, connexion avec
`admin@shopflow.local` / `Admin123!`, validation de la commande, puis menu **Admin → Commandes**
pour passer la commande à `PAID`.

---

## 12. Étape 11 — Tests et build de production

```bash
npx ng test --watch=false
```
Lance les tests Vitest une fois (sans mode surveillance) :
[`cart.store.spec.ts`](../frontend/src/app/core/cart.store.spec.ts),
[`interceptors.spec.ts`](../frontend/src/app/core/interceptors.spec.ts),
[`product-list.spec.ts`](../frontend/src/app/features/catalog/product-list.spec.ts),
[`cart.spec.ts`](../frontend/src/app/features/cart/cart.spec.ts),
[`admin-products.spec.ts`](../frontend/src/app/features/admin/admin-products.spec.ts),
[`admin-orders.spec.ts`](../frontend/src/app/features/admin/admin-orders.spec.ts),
[`app.routes.spec.ts`](../frontend/src/app/app.routes.spec.ts) et
[`app.spec.ts`](../frontend/src/app/app.spec.ts). Résultat attendu : `40 passed`.

```bash
npx ng build
```
Compile en mode **production** : minification, *tree-shaking* (suppression du code inutilisé),
noms de fichiers avec hash (`main-ND6X36AW.js`) pour le cache. Le résultat est dans
`dist/frontend/browser/` : de simples fichiers statiques, servis par Nginx au chapitre 04.
Les **budgets** d'`angular.json` font échouer le build si le bundle grossit trop.

---

## 13. Bonnes pratiques récapitulées

- Composants standalone, `inject()`, signals pour l'état, RxJS pour les flux asynchrones.
- Un service = une responsabilité (`ApiService` pour HTTP, `AuthService` pour la session, `CartStore` pour le panier).
- Intercepteurs pour les préoccupations transverses (token, erreurs).
- URL relatives `/api` + proxy de dev : le même build fonctionne partout.
- Lazy loading par écran, `track` dans `@for`, immutabilité des états.
- Les guards et validations front servent l'UX ; la sécurité est côté API.

## 🏋️ Exercices

1. Ajoutez une page « Détail produit » (`/products/:id`) en utilisant `withComponentInputBinding()`
   (l'`id` arrive directement en `input()`).
2. Ajoutez un tri (prix croissant/décroissant) au catalogue, via le paramètre `sort=price,asc`.
3. Ajoutez un spinner global piloté par un intercepteur qui compte les requêtes en cours (signal).
4. Écrivez un test de `ApiService` avec `provideHttpClientTesting()` et `HttpTestingController`.
5. Remplacez `confirm()` par un `MatDialog` pour la suppression d'un produit.

## ✅ Checklist

- [ ] `npm start` affiche le catalogue, connecté à l'API locale
- [ ] Je peux passer une commande et la faire avancer en admin
- [ ] `npx ng test --watch=false` et `npx ng build` réussissent
- [ ] Je sais expliquer : signal/computed/effect, `switchMap`, intercepteur, lazy loading, pourquoi un proxy de dev

➡️ Chapitre suivant : [04 — Docker & Docker Compose](04-docker.md)
