# 04 — Docker & Docker Compose : emballer l'application

**Objectif :** transformer le backend et le frontend en **images Docker** légères et sécurisées,
puis lancer toute la stack (base + API + front) en une seule commande.
**Fichiers :** [`backend/Dockerfile`](../backend/Dockerfile), [`frontend/Dockerfile`](../frontend/Dockerfile),
[`frontend/nginx/default.conf.template`](../frontend/nginx/default.conf.template), [`docker-compose.yml`](../docker-compose.yml).

---

## 1. Rôle de Docker

Sans Docker, pour lancer ShopFlow sur un serveur, il faut installer la bonne version de Java,
Node, Nginx et PostgreSQL, configurer chacun... et prier pour que ce soit identique à votre PC
(« ça marche sur ma machine »).

Avec Docker :
- une **image** = l'application + son environnement d'exécution, figés et versionnés ;
- un **conteneur** = une image en cours d'exécution, isolée (processus, réseau, fichiers) ;
- la même image tourne **à l'identique** sur votre PC, dans la CI et dans Kubernetes.

| Terme | Analogie |
|---|---|
| `Dockerfile` | La recette |
| Image | Le plat surgelé, prêt à réchauffer |
| Conteneur | Le plat en train d'être servi |
| Registry (Docker Hub, GHCR) | Le supermarché où l'on stocke et récupère les plats |
| Couche (*layer*) | Chaque instruction du Dockerfile produit une couche, mise en cache |

**Docker Compose** décrit **plusieurs** conteneurs qui fonctionnent ensemble (réseau, volumes,
ordre de démarrage) dans un fichier YAML.

---

## 2. Étape 1 — Le Dockerfile du backend (multi-stage)

```dockerfile
# ===== Étape 1 : compiler =====
FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline
COPY src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests \
 && java -Djarmode=tools -jar target/*.jar extract --layers --launcher --destination extracted

# ===== Étape 2 : exécuter =====
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S -g 1001 app && adduser -S -u 1001 -G app app
WORKDIR /app
COPY --from=build /app/extracted/dependencies/ ./
COPY --from=build /app/extracted/spring-boot-loader/ ./
COPY --from=build /app/extracted/snapshot-dependencies/ ./
COPY --from=build /app/extracted/application/ ./
USER 1001
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:+ExitOnOutOfMemoryError", "org.springframework.boot.loader.launch.JarLauncher"]
```

**Ligne par ligne :**

| Instruction | Explication |
|---|---|
| `FROM ... AS build` | Image de départ (JDK complet pour compiler), nommée `build` |
| `WORKDIR /app` | Dossier de travail (créé s'il n'existe pas) |
| `COPY mvnw pom.xml ./` puis `dependency:go-offline` | **On copie d'abord le `pom.xml` seul** et on télécharge les dépendances. Cette couche reste en cache tant que le `pom.xml` ne change pas : modifier une ligne de Java ne re-télécharge pas Internet |
| `--mount=type=cache,target=/root/.m2` | Cache BuildKit partagé entre builds pour le dépôt Maven |
| `COPY src src` + `package -DskipTests` | Compile et produit le `.jar`. Les tests tournent dans la CI, pas dans le build d'image |
| `-Djarmode=tools extract --layers` | Découpe le jar en 4 dossiers : dépendances (changent rarement) → code (change souvent). `target/*.jar` évite de coder la version en dur (le jar non exécutable s'appelle `*.jar.original` et n'est donc pas pris) |
| `FROM eclipse-temurin:21-jre-alpine` | **2ᵉ étape** : on repart d'une image **JRE** légère (pas de compilateur, pas de Maven, pas de sources) |
| `adduser -u 1001` + `USER 1001` | L'application ne tourne **pas en root**. UID **numérique** fixe, exigé par Kubernetes (`runAsNonRoot`) |
| `COPY --from=build ...` | Récupère seulement le résultat de l'étape 1. Couches ordonnées : un changement de code ne repousse qu'une couche de quelques Ko |
| `EXPOSE 8080` | Documente le port (n'ouvre rien à lui seul) |
| `ENTRYPOINT [...]` | Forme **exec** (tableau JSON) : Java est le processus n°1 et reçoit le signal d'arrêt `SIGTERM` (arrêt propre) |
| `-XX:MaxRAMPercentage=75` | La JVM utilise au plus 75 % de la **limite mémoire du conteneur** |
| `-XX:+ExitOnOutOfMemoryError` | En cas de saturation mémoire, la JVM s'arrête au lieu de rester bancale ; Docker/K8s la redémarre |

**Le multi-stage en chiffres :** une image mono-étape (JDK + Maven + sources + cache des
dépendances) dépasse facilement 1 Go sur disque. La nôtre fait environ 140 Mo compressés (environ 425 Mo
sur disque, dont l'essentiel est le JRE), avec une surface d'attaque bien plus petite.

[`backend/.dockerignore`](../backend/.dockerignore) exclut `target/` du *contexte de build* (ce
qui est envoyé au démon Docker), ce qui rend les builds plus rapides.

---

## 3. Étape 2 — Le Dockerfile du frontend (Node pour compiler, Nginx pour servir)

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npx ng build --configuration production

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
ENV API_UPSTREAM=http://backend:8080
EXPOSE 8080
```
- `npm ci` (et non `npm install`) : installe **exactement** les versions du `package-lock.json`.
  C'est reproductible. Le `--mount=type=cache,target=/root/.npm` garde les paquets téléchargés
  d'un build à l'autre (comme `/root/.m2` pour Maven) : si le lock change, seuls les paquets
  nouveaux sont retéléchargés.
- L'image finale ne contient **pas Node.js** (ni les 300 Mo de `node_modules`), seulement Nginx et des
  fichiers statiques (environ 80 Mo sur disque).
- `nginx-unprivileged` : Nginx tourne avec un utilisateur non-root, sur le port 8080.
- Les fichiers `*.template` du dossier `/etc/nginx/templates/` passent par `envsubst` au
  démarrage : `${API_UPSTREAM}` est remplacé par la variable d'environnement. **La même image**
  fonctionne dans Compose (`http://backend:8080`) et dans Kubernetes (`http://shopflow-api`).

**La configuration Nginx** ([`default.conf.template`](../frontend/nginx/default.conf.template)) :

| Bloc | Rôle |
|---|---|
| `location ~* \.(js\|css...)$` + `expires 1y` | Les fichiers hachés ne changent jamais : cache navigateur d'un an |
| `location ^~ /api/` + `proxy_pass` | **Reverse proxy** : relaie les appels API vers le backend. Le `^~` est important : Nginx teste les regex (`~*`) **avant** les préfixes simples, donc sans lui un `/api/.../image.png` serait servi comme un fichier statique (404) au lieu d'aller au backend |
| `location /` + `try_files $uri $uri/ /index.html` | Toute URL inconnue (`/admin/orders`) renvoie `index.html`, car c'est Angular qui gère la route |
| `location = /healthz` | Point de santé pour Docker/Kubernetes (`default_type text/plain` : sinon `return 200 "ok"` part en `application/octet-stream`) |
| `gzip on` | Compression des réponses |

---

## 4. Étape 3 — Construire et lancer les images à la main

Depuis la racine `shopflow/` :

```bash
docker build -t shopflow-api:local ./backend
```
- `build` construit une image à partir du `Dockerfile` présent dans `./backend`.
- `-t shopflow-api:local` lui donne un nom (`shopflow-api`) et un tag (`local`).
- Le 1ᵉʳ build prend quelques minutes, les suivants quelques secondes grâce au cache.

```bash
docker build -t shopflow-web:local ./frontend
```

```bash
docker images "shopflow-*"
```
Liste les images et leur taille. Le filtre est fait par Docker lui-même : la commande marche
aussi bien dans bash que dans PowerShell (où `grep` n'existe pas).

```bash
docker history shopflow-api:local
```
Montre les couches de l'image et la taille de chacune. Repérez la petite couche `application/`.

---

## 5. Étape 4 — Docker Compose : toute la stack en une commande

[`docker-compose.yml`](../docker-compose.yml) — les points clés :

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD:?Copiez .env.example en .env}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shopflow -d shopflow"]

  backend:
    build: ./backend
    environment:
      DB_URL: jdbc:postgresql://db:5432/shopflow
    depends_on:
      db:
        condition: service_healthy
```

| Notion | Explication |
|---|---|
| `services` | Chaque service devient un conteneur |
| **Réseau automatique** | Compose crée un réseau privé : le backend joint la base via le nom **`db`** (DNS interne) |
| `${DB_PASSWORD:?message}` | Valeur lue dans le fichier `.env`. Si elle manque, Compose s'arrête avec ce message |
| `volumes: pgdata:` | **Volume nommé** : les données survivent à la suppression du conteneur |
| `healthcheck` | Commande qui dit si le service est réellement prêt |
| `depends_on: condition: service_healthy` | Le backend ne démarre que quand PostgreSQL **répond**, pas seulement quand il est lancé |
| `ports: "4200:8080"` | Port de votre PC : port du conteneur |
| `deploy.resources.limits.memory` | Plafond de RAM du conteneur |

**Les secrets** : le fichier `.env` n'est **jamais** commité (il est dans `.gitignore`). On commite
un modèle sans vrais secrets : [`.env.example`](../.env.example).

```bash
cp .env.example .env
```
```bash
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -base64 48)|" .env
```
- `openssl rand -base64 48` génère 48 octets aléatoires encodés en Base64 (un secret JWT solide).
- `sed -i "s|^JWT_SECRET=.*|...|"` remplace la ligne `JWT_SECRET=...` du fichier.
- Si vous oubliez cette étape, le backend refuse de démarrer avec le message
  *« JWT_SECRET doit être une valeur Base64 »* : la valeur d'exemple contient des `_`, interdits en Base64.

> **Sous Windows PowerShell**, `sed` et `openssl` n'existent pas. Équivalent :
>
> ```powershell
> Copy-Item .env.example .env
> $b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
> (Get-Content .env) -replace '^JWT_SECRET=.*', "JWT_SECRET=$([Convert]::ToBase64String($b))" | Set-Content .env -Encoding ascii
> ```
>
> - La 2ᵉ ligne tire 48 octets aléatoires avec le générateur cryptographique de .NET (comme `openssl rand`).
> - La 3ᵉ les encode en Base64 et remplace la ligne `JWT_SECRET=` (comme `sed -i`).

> **⚠️ Port 5432 déjà pris ?** Si la base du chapitre 02 tourne encore, le service `db` ne peut
> pas publier le port 5432 et `docker compose up` échoue avec `port is already allocated`.
> Arrêtez-la d'abord (elle n'est pas supprimée) :
>
> ```bash
> docker stop shopflow-dev-db
> ```
>
> Pour la retrouver plus tard : `docker compose down` puis `docker start shopflow-dev-db`.

```bash
docker compose up -d --build
```
- `up` crée le réseau, les volumes et les conteneurs, puis les démarre dans le bon ordre.
- `-d` : en arrière-plan.
- `--build` : reconstruit les images si le code a changé.

```bash
docker compose ps
```
État des services. Attendez `(healthy)` pour `db` et `backend`.

Ouvrez **http://localhost:4200** : l'application complète tourne, sans Java ni Node lancés sur votre PC.

---

## 6. Étape 5 — Les commandes du quotidien

| Commande | Ce qu'elle fait |
|---|---|
| `docker compose logs -f backend` | Suit les logs du backend en direct (`-f` = *follow*, `Ctrl+C` pour quitter) |
| `docker compose exec db psql -U shopflow` | Ouvre une console SQL **dans** le conteneur de la base (`\dt` liste les tables, `\q` quitte) |
| `docker compose exec backend id` | Vérifie l'utilisateur du processus : `uid=1001(app)`, pas root ✔ |
| `docker compose restart backend` | Redémarre un service |
| `docker compose up -d --build frontend` | Reconstruit et relance uniquement le front |
| `docker stats` | Consommation CPU/RAM de chaque conteneur en temps réel |
| `docker compose down` | Arrête et supprime les conteneurs et le réseau (**les données du volume sont conservées**) |
| `docker compose down -v` | Supprime **aussi** les volumes, donc la base repart de zéro |
| `docker system df` | Espace disque utilisé par Docker |
| `docker system prune` | Supprime conteneurs arrêtés, réseaux inutilisés, images orphelines **et le cache de build**. ⚠️ Voir l'avertissement ci-dessous |
| `docker image prune` | Supprime seulement les images orphelines (`<none>`), sans risque |
| `docker builder prune --filter until=168h` | Supprime seulement le cache de build de plus de 7 jours |

> **⚠️ `docker system prune` supprime plus que prévu :**
>
> - **tous les conteneurs arrêtés**, y compris la base `shopflow-dev-db` du chapitre 02 si vous
>   l'avez arrêtée pour lancer Compose. Ses données restent dans un volume anonyme (au nom
>   illisible), mais le conteneur est perdu et il faut le recréer à la main en rattachant ce volume ;
> - **le cache de build**, y compris les caches `/root/.m2` et `/root/.npm` des `--mount=type=cache` :
>   le build suivant retélécharge toutes les dépendances Maven et npm (plusieurs minutes).
>
> Vérifiez d'abord avec `docker ps -a --filter status=exited` et `docker system df`, ou
> préférez les deux commandes ciblées du tableau.

---

## 7. Étape 6 — Scanner les images (sécurité)

**Trivy** (gratuit, open source) détecte les vulnérabilités connues (CVE) dans les images.
Pas besoin de l'installer : on le lance dans un conteneur.

```bash
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest image --severity HIGH,CRITICAL shopflow-api:local
```
- `-v /var/run/docker.sock:...` donne à Trivy l'accès au démon Docker pour lire l'image locale.
- `--severity HIGH,CRITICAL` n'affiche que les failles graves.

En entreprise, ce scan est bloquant dans la CI (chapitre 05).

---

## 8. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `port is already allocated` | Un autre programme utilise 4200/8080/5432 | Arrêtez-le (ex. `docker stop shopflow-dev-db` du chapitre 02) ou changez le port à gauche du `:` |
| Backend `unhealthy` | Mauvais mot de passe DB, base pas prête | `docker compose logs backend` |
| Erreur Flyway « checksum mismatch » | Un script `V1`/`V2` a été modifié | En dev : `docker compose down -v` |
| Le front affiche une erreur réseau | Backend arrêté | `docker compose ps` |

## 9. Bonnes pratiques récapitulées

- Multi-stage : outils de build dans l'étape 1, image finale minimale.
- Ordonner les instructions de la moins changeante à la plus changeante (cache).
- Utilisateur non-root avec UID numérique ; forme exec de l'`ENTRYPOINT`.
- Pas de secrets dans les images ni dans Git ; configuration par variables d'environnement.
- Tags explicites (`postgres:16-alpine`), jamais `latest` en production.
- `.dockerignore`, healthchecks, limites mémoire, scan de vulnérabilités.

## 🏋️ Exercices

1. Mesurez la taille d'une image mono-stage (un seul `FROM eclipse-temurin:21-jdk` avec `COPY` +
   `mvnw package` + `java -jar`) et comparez-la à la version multi-stage.
2. Modifiez une ligne de Java, reconstruisez, et observez quelles couches sont `CACHED`.
3. Ajoutez un service **Adminer** (`image: adminer`, port 8090) pour explorer la base dans le navigateur.
4. Ajoutez au service `backend` un `restart: unless-stopped`, tuez le processus
   (`docker compose exec backend kill 1`) et observez le redémarrage.

## ✅ Checklist

- [ ] `docker compose up -d --build` lance la stack ; http://localhost:4200 fonctionne
- [ ] `docker compose exec backend id` affiche un utilisateur non-root
- [ ] Je sais expliquer : image et conteneur, multi-stage, cache des couches, volume, healthcheck, réseau Compose
- [ ] `docker compose down` pour libérer la RAM avant le chapitre 06

➡️ Chapitre suivant : [05 — CI/CD avec GitHub Actions](05-ci-cd-github-actions.md)
