# 02 — Backend : API REST avec Java 21 et Spring Boot 3

**Objectif :** construire l'API qui gère comptes, catalogue et commandes, sécurisée par JWT et testée automatiquement.
**Code :** dossier [`backend/`](../backend).

---

## 1. Rôle des outils

| Outil | Rôle |
|---|---|
| **Java 21** | Le langage. Version LTS avec records, pattern matching et virtual threads |
| **Spring Boot** | Framework qui configure automatiquement serveur web, base, sécurité, etc. (*auto-configuration*) |
| **Maven** (`./mvnw`) | Télécharge les dépendances, compile, teste et produit le `.jar` exécutable |
| **Spring Web** | Crée les endpoints REST et embarque le serveur Tomcat |
| **Spring Data JPA / Hibernate** | Transforme les objets Java en SQL (ORM) |
| **Flyway** | Applique les scripts SQL versionnés au démarrage (migrations) |
| **Spring Security + OAuth2 Resource Server** | Authentification et autorisation par JWT |
| **Bean Validation** | Valide les données reçues (`@NotBlank`, `@Email`...) |
| **Actuator** | Expose la santé de l'application (`/actuator/health`) pour Docker et Kubernetes |
| **springdoc-openapi** | Génère la documentation interactive Swagger UI |
| **JUnit 5, AssertJ, Testcontainers** | Tests unitaires et tests d'intégration avec une vraie base PostgreSQL |

---

## 2. Architecture en couches

```
Requête HTTP
    │
┌───▼─────────────┐  Reçoit le JSON, valide, appelle le service. AUCUNE logique métier.
│  Controller     │  ex : ProductController
└───┬─────────────┘
┌───▼─────────────┐  Logique applicative + transactions (@Transactional).
│  Service        │  ex : CatalogService, OrderService
└───┬─────────────┘
┌───▼─────────────┐  Accès aux données (interfaces Spring Data).
│  Repository     │  ex : ProductRepository
└───┬─────────────┘
┌───▼─────────────┐  Objets métier mappés sur les tables + règles métier.
│  Entity         │  ex : Product.decreaseStock()
└─────────────────┘
```

Les **DTO** (*Data Transfer Objects*, des `record` Java) sont le contrat JSON de l'API.
On n'expose **jamais** une entité JPA directement : cela évite les fuites de données (le hash du
mot de passe !), les boucles infinies de sérialisation et le couplage entre base et API.

---

## 3. Étape 1 — Générer le projet

Allez sur https://start.spring.io et choisissez :

| Champ | Valeur |
|---|---|
| Project | Maven |
| Language | Java |
| Spring Boot | la dernière **3.5.x** |
| Group / Artifact | `com.shopflow` / `shopflow-api` |
| Java | 21 |
| Dependencies | Spring Web, Validation, Spring Data JPA, PostgreSQL Driver, Flyway Migration, Spring Security, OAuth2 Resource Server, Spring Boot Actuator, Prometheus, Testcontainers |

Cliquez sur **Generate**, décompressez dans `shopflow/backend`. Ajoutez ensuite à la main dans
`pom.xml` la dépendance `springdoc-openapi-starter-webmvc-ui`, ainsi que
`flyway-database-postgresql` (indispensable depuis Flyway 10 pour PostgreSQL).
Comparez avec [`backend/pom.xml`](../backend/pom.xml), commenté ligne par ligne.

**Points clés du `pom.xml` :**
- `<parent>spring-boot-starter-parent</parent>` : fixe des versions **compatibles entre elles**
  pour des centaines de librairies. Vous n'écrivez presque jamais de `<version>`.
- Les **starters** (`spring-boot-starter-web`...) regroupent les dépendances d'une fonctionnalité.
- `<scope>test</scope>` : dépendance utilisée uniquement pour les tests, absente du `.jar` final.
- `spring-boot-maven-plugin` : produit un « fat jar » exécutable avec `java -jar`.

---

## 4. Étape 2 — Démarrer une base PostgreSQL pour le développement

On utilise Docker pour ne rien installer (Docker est détaillé au chapitre 04) :

```bash
docker run -d --name shopflow-dev-db -e POSTGRES_DB=shopflow -e POSTGRES_USER=shopflow -e POSTGRES_PASSWORD=shopflow -p 5432:5432 postgres:16-alpine
```
| Élément | Signification |
|---|---|
| `-d` | *detached* : tourne en arrière-plan |
| `--name shopflow-dev-db` | nom du conteneur, pour le retrouver |
| `-e VAR=valeur` | variables d'environnement lues par l'image PostgreSQL pour créer la base et l'utilisateur |
| `-p 5432:5432` | publie le port 5432 du conteneur sur le port 5432 de votre machine |
| `postgres:16-alpine` | image officielle PostgreSQL 16, variante *alpine* (légère) |

Vérifiez avec `docker ps` (le conteneur doit être `Up`). Pour l'arrêter : `docker stop shopflow-dev-db`.

---

## 5. Étape 3 — La configuration : `application.yml`

Fichier : [`src/main/resources/application.yml`](../backend/src/main/resources/application.yml)

```yaml
spring:
  datasource:
    url: ${DB_URL:jdbc:postgresql://localhost:5432/shopflow}
```
La syntaxe `${DB_URL:valeur}` signifie : « utilise la variable d'environnement `DB_URL` si elle
existe, sinon la valeur par défaut ». **C'est le principe 12-Factor App** : le même `.jar` tourne
en dev, dans Docker et dans Kubernetes. Seules les variables d'environnement changent.

Réglages importants :

| Propriété | Pourquoi |
|---|---|
| `jpa.open-in-view: false` | Empêche Hibernate de lancer des requêtes SQL depuis la couche web (cache les problèmes de performance) |
| `jpa.hibernate.ddl-auto: validate` | Hibernate **vérifie** le schéma sans jamais le modifier : c'est Flyway qui le gère |
| `hibernate.default_batch_fetch_size: 50` | Regroupe les chargements paresseux par lots (limite le problème N+1) |
| `threads.virtual.enabled: true` | Java 21 : chaque requête HTTP tourne dans un *virtual thread* très léger |
| `server.shutdown: graceful` | À l'arrêt, termine les requêtes en cours (indispensable pour les mises à jour Kubernetes sans coupure) |
| `management.endpoint.health.probes.enabled` | Expose `/actuator/health/liveness` et `/readiness` pour Kubernetes |
| `app.jwt.secret: ${JWT_SECRET}` | Clé de signature des tokens, **sans valeur par défaut** : si `JWT_SECRET` manque, l'application refuse de démarrer. Une clé par défaut écrite dans le dépôt permettrait à n'importe qui de forger un token admin. Idem pour `ADMIN_PASSWORD` |

**Le profil `dev`.** Les valeurs de confort (secret JWT, mot de passe admin) sont dans
[`application-dev.yml`](../backend/src/main/resources/application-dev.yml), chargé **en plus** de
`application.yml` quand le profil `dev` est actif. `./mvnw spring-boot:run` l'active automatiquement
(configuration du `spring-boot-maven-plugin` dans le `pom.xml`), ainsi que les tests
(`@ActiveProfiles("dev")`). Le `.jar` lancé dans Docker ou Kubernetes n'active aucun profil : les
secrets doivent y être fournis. Pour lancer depuis l'IDE, ajoutez la variable d'environnement
`SPRING_PROFILES_ACTIVE=dev` à la configuration d'exécution.

Les propriétés `app.*` sont chargées dans un `record` typé : [`config/AppProperties.java`](../backend/src/main/java/com/shopflow/config/AppProperties.java).

---

## 6. Étape 4 — Le schéma de base avec Flyway

Dossier : `src/main/resources/db/migration/`

- [`V1__init_schema.sql`](../backend/src/main/resources/db/migration/V1__init_schema.sql) : création des tables.
- [`V2__seed_catalog.sql`](../backend/src/main/resources/db/migration/V2__seed_catalog.sql) : données de démonstration.

**Comment fonctionne Flyway :** au démarrage, il crée une table `flyway_schema_history` et
exécute dans l'ordre chaque script `V<n>__description.sql` non encore appliqué. Toutes les bases
(la vôtre, celle d'un collègue, la production) suivent ainsi exactement le même historique.

**Bonnes pratiques :**
- Un script appliqué n'est **jamais modifié** (Flyway détecte le changement de checksum et refuse
  de démarrer). Pour corriger, on crée `V3__...`.
- Les contraintes vivent **aussi** en base (`CHECK (price > 0)`, `REFERENCES`, `UNIQUE`) : la base
  reste cohérente même si un autre programme y écrit.
- On indexe les colonnes de jointure et de recherche (`CREATE INDEX idx_product_category ...`).
- `orders` au lieu de `order`, car `ORDER` est un mot réservé SQL.

---

## 7. Étape 5 — Les entités JPA

Exemple : [`catalog/Product.java`](../backend/src/main/java/com/shopflow/catalog/Product.java)

```java
@Entity                                    // cette classe correspond à une table
public class Product {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)   // clé générée par BIGSERIAL
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)      // N produits → 1 catégorie
    @JoinColumn(name = "category_id")
    private Category category;

    @Version                                // verrouillage optimiste
    private long version;

    public void decreaseStock(int quantity) {   // la règle métier vit DANS l'entité
        if (quantity > stock) throw new BusinessException("Stock insuffisant...");
        stock -= quantity;
    }
}
```

| Annotation | Explication |
|---|---|
| `@Entity` | Hibernate gère cette classe et la mappe sur la table `product` |
| `@Id` + `@GeneratedValue(IDENTITY)` | Clé primaire générée par la base |
| `@ManyToOne(fetch = LAZY)` | Relation vers la catégorie, chargée **seulement si on y accède**. Par défaut, `@ManyToOne` est EAGER : on passe toujours en LAZY |
| `@Version` | À chaque UPDATE, Hibernate vérifie que la version n'a pas changé. Si deux clients achètent le dernier article en même temps, le second reçoit une erreur au lieu d'écraser le stock |
| `@Enumerated(EnumType.STRING)` | Stocke `"ADMIN"` plutôt qu'un chiffre : robuste si on réordonne l'enum |
| `protected Product() {}` | Constructeur vide exigé par JPA, `protected` pour qu'on ne l'utilise pas |

**Le modèle riche :** `Order.addLine()` décrémente le stock et fige le prix ; `Order.changeStatus()`
vérifie la transition et remet en stock si on annule. Les règles sont au même endroit et testables
sans base de données.

**La machine à états** [`order/OrderStatus.java`](../backend/src/main/java/com/shopflow/order/OrderStatus.java)
utilise un `switch` expression de Java 21. Il est **exhaustif** : si on ajoute un statut, le
compilateur oblige à traiter le nouveau cas.

---

## 8. Étape 6 — Les repositories (accès aux données)

```java
public interface ProductRepository extends JpaRepository<Product, Long> {
    @EntityGraph(attributePaths = "category")
    @Query("select p from Product p where (:q is null or lower(p.name) like ...)")
    Page<Product> search(String q, Long categoryId, Pageable pageable);
}
```
- On écrit une **interface** : Spring Data génère l'implémentation au démarrage.
- `JpaRepository` fournit déjà `findById`, `save`, `deleteById`, `findAll(Pageable)`...
- Les méthodes nommées comme `findByEmailIgnoreCase` sont traduites en SQL automatiquement.
- `@Query` écrit une requête **JPQL** (on manipule des objets Java, pas des tables).

**Le problème N+1** (question d'entretien très fréquente) : afficher 12 produits avec leur
catégorie déclenche 1 requête pour les produits, puis 12 requêtes pour les catégories.
`@EntityGraph(attributePaths = "category")` charge tout en **une seule** requête avec une jointure.

---

## 9. Étape 7 — DTO et validation

Fichier : [`catalog/CatalogDtos.java`](../backend/src/main/java/com/shopflow/catalog/CatalogDtos.java)

```java
public record ProductRequest(
        @NotBlank @Size(max = 120) String name,
        @NotNull @DecimalMin("0.01") BigDecimal price,
        @PositiveOrZero int stock,
        @NotNull Long categoryId) {}
```
- Un `record` est une classe immuable avec constructeur, accesseurs, `equals`, `hashCode` et
  `toString` générés. C'est le format idéal pour un DTO.
- Les annotations de validation s'activent avec `@Valid` dans le contrôleur. Si un champ est
  invalide, la requête est rejetée en **400** avant d'atteindre le service.
- `BigDecimal` pour l'argent, **jamais** `double` (`0.1 + 0.2 != 0.3` en virgule flottante).

---

## 10. Étape 8 — Services et transactions

Fichier : [`order/OrderService.java`](../backend/src/main/java/com/shopflow/order/OrderService.java)

```java
@Service
@Transactional(readOnly = true)          // par défaut : lecture seule
public class OrderService {
    @Transactional                        // écriture : transaction complète
    public OrderResponse placeOrder(Long userId, CreateOrderRequest req) { ... }
}
```
- `@Transactional` : tout ce que fait la méthode est validé ensemble (**commit**) ou annulé ensemble
  (**rollback**) en cas d'exception. Si le 3ᵉ produit d'une commande manque de stock, les deux
  premiers ne sont pas décrémentés.
- `readOnly = true` : optimisation (pas de détection de modifications) et intention claire.
- **Dirty checking :** dans `updateProduct`, on modifie l'entité sans appeler `save()`. Hibernate
  détecte le changement et fait l'UPDATE au commit.
- **Injection par constructeur** (pas de `@Autowired` sur les champs) : les dépendances sont
  explicites, `final` et faciles à remplacer dans les tests.

---

## 11. Étape 9 — Les contrôleurs REST

| Méthode | URL | Accès | Rôle |
|---|---|---|---|
| POST | `/api/auth/register` | public | Créer un compte → token |
| POST | `/api/auth/login` | public | Se connecter → token |
| POST | `/api/auth/refresh` | public | Échanger un refresh token (usage unique) contre une nouvelle paire — exercice 5 |
| POST | `/api/auth/logout` | public | Révoquer un refresh token — exercice 5 |
| GET | `/api/auth/me` | connecté | Mon profil |
| GET | `/api/products?q=&categoryId=&page=&size=&sort=` | public | Recherche paginée |
| GET | `/api/products/{id}` | public | Détail d'un produit |
| GET | `/api/categories` | public | Liste des catégories |
| POST | `/api/orders` | connecté | Passer commande |
| GET | `/api/orders` | connecté | Mes commandes |
| GET | `/api/orders/{id}` | connecté | Une commande (la mienne, ou toutes pour un ADMIN ; sinon 404) |
| POST | `/api/orders/{id}/cancel` | connecté | Annuler ma commande |
| POST/PUT/DELETE | `/api/admin/products[/{id}]` | ADMIN | Gérer le catalogue |
| POST | `/api/admin/categories` | ADMIN | Créer une catégorie |
| GET | `/api/admin/categories/{id}/products/count` | ADMIN | Nombre de produits d'une catégorie — exercice 1 |
| GET | `/api/admin/orders` | ADMIN | Toutes les commandes |
| PATCH | `/api/admin/orders/{id}/status` | ADMIN | Changer le statut |

**Conventions REST respectées :** noms au pluriel, verbes HTTP (GET lit, POST crée, PUT remplace,
PATCH modifie partiellement, DELETE supprime), et codes de retour justes : `201 Created`,
`204 No Content`, `400` validation, `401` non connecté, `403` interdit, `404` introuvable, `409` conflit métier.

---

## 12. Étape 10 — Gestion centralisée des erreurs

Fichier : [`common/GlobalExceptionHandler.java`](../backend/src/main/java/com/shopflow/common/GlobalExceptionHandler.java)

`@RestControllerAdvice` intercepte les exceptions de **tous** les contrôleurs et renvoie un JSON
standard (RFC 7807 *Problem Details*) :

```json
{ "type": "about:blank", "title": "Règle métier violée", "status": 409,
  "detail": "Stock insuffisant pour « Bureau assis-debout » (disponible : 8)",
  "timestamp": "2026-11-30T16:22:00Z" }
```
Le frontend affiche simplement `detail`. On ne renvoie **jamais** de stack trace au client.

---

## 13. Étape 11 — La sécurité JWT

**Le flux :**
```
1. POST /api/auth/login {email, password}
2. L'API vérifie le hash BCrypt du mot de passe
3. L'API signe un JWT (HS256) : { sub: email, uid: 42, roles: ["CUSTOMER"], exp: ... }
4. Le navigateur envoie ensuite : Authorization: Bearer eyJhbGciOi...
5. À chaque requête, Spring vérifie la signature et l'expiration, puis lit les rôles
```

Un JWT a 3 parties séparées par des points : `en-tête.contenu.signature`. Le contenu est
**lisible par tous** (encodé en Base64, pas chiffré) : n'y mettez jamais de donnée sensible.
La signature garantit qu'il n'a pas été modifié. Collez un token sur https://jwt.io pour le voir.

Fichier : [`config/SecurityConfig.java`](../backend/src/main/java/com/shopflow/config/SecurityConfig.java)

| Réglage | Explication |
|---|---|
| `csrf.disable()` | CSRF protège les sessions à cookie. Notre API n'a pas de cookie : le token est envoyé explicitement |
| `SessionCreationPolicy.STATELESS` | Aucune session serveur. N'importe quel pod peut traiter n'importe quelle requête, ce qui est indispensable pour monter en charge horizontalement |
| `requestMatchers(...).permitAll()` | URL publiques (login, catalogue en lecture, santé, Swagger) |
| `requestMatchers("/api/admin/**").hasRole("ADMIN")` | Tout `/api/admin` exige le rôle ADMIN |
| `oauth2ResourceServer(jwt...)` | Active la validation des JWT avec le `JwtDecoder` |
| `macAlgorithm(HS256)` | Seul HS256 est accepté : un token `"alg": "none"` (sans signature) est refusé |
| `JwtValidators.createDefaultWithIssuer("shopflow")` | Vérifie l'expiration **et** l'émetteur (`iss`) : un token signé par un autre système est refusé |
| `JwtGrantedAuthoritiesConverter` | Transforme le claim `roles: ["ADMIN"]` en autorité `ROLE_ADMIN` |
| `PasswordEncoderFactories...` | BCrypt avec préfixe `{bcrypt}` : on pourra changer d'algorithme sans casser les anciens mots de passe |

[`user/TokenService.java`](../backend/src/main/java/com/shopflow/user/TokenService.java) fabrique le token.
[`user/AdminInitializer.java`](../backend/src/main/java/com/shopflow/user/AdminInitializer.java) crée le
compte admin au démarrage à partir de variables d'environnement. Il n'y a **pas de mot de passe dans le code SQL**.

> **Sécurité : à retenir pour l'entretien.** Le message d'erreur de login est identique, que
> l'email ou le mot de passe soit faux (pour ne pas révéler quels comptes existent). Le **temps de
> réponse** aussi : BCrypt est toujours exécuté, contre un hash factice si l'email est inconnu
> (sinon ~15 ms au lieu de ~130 ms trahiraient les comptes inexistants). Une commande
> d'un autre client renvoie 404 et non 403 (pour ne pas révéler qu'elle existe).

---

## 14. Étape 12 — Lancer et tester l'API à la main

```bash
cd backend
```
```bash
./mvnw spring-boot:run
```
- `./mvnw` : le Maven Wrapper (télécharge Maven la 1ʳᵉ fois).
- `spring-boot:run` : compile et lance l'application, avec le profil `dev` (voir l'étape 3).
- Dans les logs, vous verrez `The following 1 profile is active: "dev"`, Flyway appliquer `V1` et
  `V2`, puis `Compte administrateur créé` et `Tomcat started on port 8080`. Au lancement suivant,
  Flyway indique `Schema "public" is up to date` et l'admin n'est pas recréé : c'est normal.

Dans un **second terminal**, testez avec `curl` :

```bash
curl -s "http://localhost:8080/api/products?size=2"
```
Liste paginée publique. `-s` masque la barre de progression.

```bash
curl -s -X POST http://localhost:8080/api/auth/register -H "Content-Type: application/json" -d '{"email":"alice@test.com","password":"Password123","fullName":"Alice"}'
```
- `-X POST` : méthode HTTP.
- `-H` : ajoute un en-tête (ici, on envoie du JSON).
- `-d` : le corps de la requête. Réponse : `201` avec un `accessToken`.

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" -d '{"email":"alice@test.com","password":"Password123"}' | sed -E 's/.*"accessToken":"([^"]+)".*/\1/')
```
Se connecte et stocke le token dans la variable shell `TOKEN` (`sed` extrait la valeur du JSON).

```bash
curl -s -X POST http://localhost:8080/api/orders -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"items":[{"productId":3,"quantity":2}]}'
```
Passe une commande de 2 claviers avec le token.

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/admin/orders -H "Authorization: Bearer $TOKEN"
```
Affiche seulement le code HTTP : **403**, car Alice n'est pas admin. `-o /dev/null` jette le
corps, `-w` affiche le code.

> **Sous Windows PowerShell 5.1**, les commandes ci-dessus ne fonctionnent pas telles quelles :
>
> - `curl` y est un **alias** d'`Invoke-WebRequest`. Tapez `curl.exe` pour le vrai curl.
> - PowerShell 5.1 **supprime les `"`** du JSON passé à un `.exe` : l'API reçoit
>   `{email:alice@test.com,...}` et répond 400. Il faut écrire `\"`.
> - `TOKEN=$(... | sed ...)`, `/dev/null` et `\n` n'existent pas.
>
> Équivalents :
>
> ```powershell
> Invoke-RestMethod "http://localhost:8080/api/products?size=2"
>
> $body = @{ email='alice@test.com'; password='Password123'; fullName='Alice' } | ConvertTo-Json
> Invoke-RestMethod -Method Post http://localhost:8080/api/auth/register -ContentType 'application/json' -Body $body
>
> # ou avec curl.exe, guillemets échappés
> curl.exe -s -X POST http://localhost:8080/api/auth/register -H "Content-Type: application/json" -d '{\"email\":\"alice@test.com\",\"password\":\"Password123\",\"fullName\":\"Alice\"}'
>
> $TOKEN = (Invoke-RestMethod -Method Post http://localhost:8080/api/auth/login -ContentType 'application/json' -Body (@{ email='alice@test.com'; password='Password123' } | ConvertTo-Json)).accessToken
>
> Invoke-RestMethod -Method Post http://localhost:8080/api/orders -Headers @{ Authorization = "Bearer $TOKEN" } -ContentType 'application/json' -Body (@{ items = @(@{ productId=3; quantity=2 }) } | ConvertTo-Json -Depth 3)
>
> curl.exe -s -o NUL -w "%{http_code}`n" http://localhost:8080/api/admin/orders -H "Authorization: Bearer $TOKEN"
> ```
>
> - `ConvertTo-Json` s'arrête à une profondeur de 2 par défaut : sans `-Depth 3`, le tableau
>   `items` est envoyé sous forme de texte (`"System.Collections.Hashtable"`) et l'API répond 400.
> - `Invoke-RestMethod` 5.1 affiche mal les accents (`Clavier mÃ©canique`) : les données sont
>   correctes, c'est l'affichage. PowerShell 7 (`pwsh`) ou `curl.exe` n'ont pas ce défaut.

**Swagger UI :** ouvrez http://localhost:8080/swagger-ui.html. Cliquez sur **Authorize**, collez
un token, et testez chaque endpoint depuis le navigateur.

**Santé et métriques :** http://localhost:8080/actuator/health et `/actuator/prometheus`.

Arrêtez l'API avec `Ctrl+C`.

---

## 15. Étape 13 — Les tests automatisés

**Test unitaire** : [`OrderTest.java`](../backend/src/test/java/com/shopflow/order/OrderTest.java).
Il teste la logique métier pure, sans Spring ni base, et s'exécute en millisecondes.

**Test d'intégration** : [`ShopflowIntegrationTest.java`](../backend/src/test/java/com/shopflow/ShopflowIntegrationTest.java)

```java
@SpringBootTest(webEnvironment = RANDOM_PORT)   // démarre toute l'application sur un port libre
@Testcontainers
class ShopflowIntegrationTest {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
```
- **Testcontainers** démarre un vrai PostgreSQL dans Docker pour la durée des tests, puis le détruit.
- `@ServiceConnection` branche automatiquement Spring sur ce conteneur.
- On teste les vrais scénarios HTTP : inscription, commande, 403 pour un client, 409 si stock
  insuffisant, 400 avec la liste des champs invalides.

```bash
./mvnw test
```
Lance les tests (Docker doit tourner).

```bash
./mvnw verify
```
Lance les tests puis produit le `.jar` dans `target/`. C'est la commande utilisée par la CI.

Résultat attendu : `Tests run: 16, Failures: 0, Errors: 0` (4 tests unitaires + 12 tests
d'intégration, dont 5 qui couvrent les exercices 1, 2, 3 et 5, et 1 la mise à jour perdue côté admin).

---

## 16. Bonnes pratiques récapitulées

- Organisation par fonctionnalité, couches Controller → Service → Repository → Entity.
- DTO en `record`, jamais d'entité exposée, validation à l'entrée.
- Schéma géré par Flyway, `ddl-auto=validate`, `open-in-view=false`.
- `@ManyToOne(fetch = LAZY)` + `@EntityGraph` contre le N+1. Pagination limitée à 100 éléments
  et tri sur liste blanche.
- Verrouillage optimiste (`@Version`) sur les données disputées (stock).
- Configuration par variables d'environnement, **aucun secret dans le code** : pas de valeur par
  défaut pour les secrets, valeurs de confort limitées au profil `dev`.
- Erreurs standardisées (ProblemDetail), codes HTTP précis.
- API stateless (JWT), mots de passe hachés BCrypt, principe du moindre privilège.

## 🏋️ Exercices

1. Ajoutez `GET /api/admin/categories/{id}/products/count`, qui renvoie le nombre de produits d'une catégorie.
2. Ajoutez une migration `V3__add_product_sku.sql` avec une colonne `sku` unique, et mettez à jour
   l'entité, le DTO et les tests.
3. Écrivez un test qui vérifie qu'un client ne peut pas voir la commande d'un autre client (404).
4. Activez `spring.jpa.show-sql=true` et comptez les requêtes SQL d'un `GET /api/orders`. Retirez
   l'`@EntityGraph` et observez la différence.
5. (Avancé) Ajoutez un refresh token stocké en base, avec rotation à chaque utilisation.

## ✅ Checklist

- [ ] `./mvnw verify` est vert (16 tests)
- [ ] Je sais lancer l'API et la tester avec `curl` et Swagger
- [ ] Je sais expliquer : `@Transactional`, N+1, `@Version`, Flyway, le flux JWT, pourquoi des DTO

➡️ Chapitre suivant : [03 — Frontend Angular](03-frontend-angular.md)
