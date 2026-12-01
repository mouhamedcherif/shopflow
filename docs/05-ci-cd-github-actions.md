# 05 — CI/CD avec GitHub Actions (gratuit)

**Objectif :** à chaque `git push`, tester automatiquement le code ; sur `main`, construire les
images, les publier sur un registre et les déployer sur un cluster Kubernetes de test.
**Fichier :** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

---

## 1. Rôle de la CI/CD

| Terme | Définition |
|---|---|
| **CI** (Intégration Continue) | Chaque modification est compilée et testée automatiquement. Un bug est détecté en minutes, pas en semaines |
| **CD** (Livraison/Déploiement Continu) | L'artefact validé (image Docker) est publié et déployé automatiquement |
| **Pipeline** | La suite d'étapes : build → tests → image → scan → déploiement |
| **Runner** | La machine (fournie par GitHub) qui exécute le pipeline |

**Pourquoi GitHub Actions :** intégré à GitHub, **gratuit et illimité pour les dépôts publics**
(2 000 minutes/mois pour les privés), et la syntaxe est proche de GitLab CI.

**Pourquoi GHCR** (GitHub Container Registry, `ghcr.io`) : registre d'images gratuit, authentifié
automatiquement dans les workflows. Il joue le rôle d'AWS ECR.

---

## 2. Étape 1 — Publier le projet sur GitHub

Sur https://github.com/new : créez un dépôt **public** nommé `shopflow` (sans README, puisque
nous en avons déjà un). Puis, dans le terminal :

```bash
cd ~/projets/shopflow
```
```bash
git add .
```
Prépare (*stage*) tous les fichiers. Le `.gitignore` exclut `.env`, `node_modules/`, `target/`...

```bash
git status
```
**Vérifiez toujours** la liste : aucun `.env`, aucun `terraform.tfstate`, aucun `vault.yml`.

```bash
git commit -m "feat: application ShopFlow complète"
```
Enregistre un instantané. Convention *Conventional Commits* : `feat:`, `fix:`, `docs:`, `ci:`...

```bash
git remote add origin https://github.com/<votre-user>/shopflow.git
```
Déclare le dépôt distant sous le nom `origin`.

```bash
git push -u origin main
```
Envoie la branche `main`. `-u` mémorise le lien local ↔ distant (ensuite, `git push` suffit).
GitHub demande une authentification : utilisez un *Personal Access Token* ou `gh auth login`
(GitHub CLI) ; les mots de passe ne sont plus acceptés.

Allez dans l'onglet **Actions** du dépôt : le pipeline démarre automatiquement.

---

## 3. Étape 2 — Comprendre le workflow

```
                  ┌──────────┐
push / PR ──────► │ backend  │──┐
                  ├──────────┤  │     (seulement sur main)
                  │ frontend │──┼──► ┌────────┐     ┌────────────┐
                  ├──────────┤  │    │ images │ ──► │ deploy-e2e │
                  │  infra   │──┘    │ → GHCR │     │   (kind)   │
                  └──────────┘       └────────┘     └────────────┘
                 en parallèle         matrix x2      cluster jetable
```

### Les déclencheurs
```yaml
on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:
```
- `push` sur `main` : pipeline complet.
- `pull_request` : tests seulement (on ne publie pas d'image depuis une branche non validée).
- `workflow_dispatch` : bouton « Run workflow » pour lancer à la main.

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```
Si vous poussez 3 commits d'affilée, seul le dernier est testé : cela économise des minutes.

```yaml
permissions:
  contents: read
```
**Moindre privilège** : par défaut, le token du workflow ne peut que lire le code. Le job
`images` ajoute `packages: write` uniquement pour lui.

### Job `backend`
```yaml
- uses: actions/checkout@v4          # récupère le code
- uses: actions/setup-java@v4        # installe Java 21 + cache Maven
  with: { distribution: temurin, java-version: "21", cache: maven }
- run: ./mvnw -B verify              # compile + tests (Testcontainers utilise le Docker du runner)
```
- `uses:` exécute une **action** réutilisable (publiée par GitHub ou la communauté).
- `run:` exécute une commande shell.
- `-B` (*batch mode*) : logs Maven sans couleurs ni animations, adaptés à la CI.
- `actions/upload-artifact` conserve les rapports de tests, même en cas d'échec (`if: always()`).

### Job `frontend`
`npm ci` → `ng test` → `ng build`. Le cache npm (`cache: npm`) accélère les exécutions suivantes.

### Job `infra`
Valide l'Infrastructure as Code **avant** qu'elle serve : `terraform fmt -check` et `validate`,
`helm lint`, `ansible-playbook --syntax-check`.

### Job `images` (uniquement sur `main`)
```yaml
needs: [backend, frontend, infra]      # attend que les 3 jobs soient verts
strategy:
  matrix:
    component:
      - { name: shopflow-api, context: backend }
      - { name: shopflow-web, context: frontend }
```
- `needs` crée une dépendance : **pas d'image si un test échoue**.
- `matrix` lance le même job 2 fois en parallèle (API et Web) : pas de duplication de code.
- `docker/login-action` se connecte à `ghcr.io` avec `secrets.GITHUB_TOKEN`, un jeton **fourni
  automatiquement** et valable le temps du job. **Aucun secret à créer.**
- `docker/build-push-action` construit et pousse 2 tags :
  - `sha-a1b2c3d` : **immuable**, lié au commit. C'est ce tag que l'on déploie (traçabilité, rollback) ;
  - `latest` : pratique pour tester à la main, jamais utilisé pour déployer.
- `cache-from/cache-to: type=gha` : cache des couches Docker entre exécutions.
- **Trivy** fait échouer le job si une vulnérabilité CRITICAL corrigeable est trouvée.

### Job `deploy-e2e` : un vrai déploiement Kubernetes, gratuit
```yaml
- uses: helm/kind-action@v1            # crée un cluster Kubernetes kind DANS le runner
- run: helm upgrade --install shopflow infra/helm/shopflow ... --set api.image.tag=sha-xxxx --atomic --wait
- run: curl --fail ... /api/products   # smoke test
```
On déploie **les images qui viennent d'être publiées**, avec le **vrai chart Helm** du chapitre 06,
puis on vérifie que l'application répond. Le cluster est détruit à la fin du job.
C'est l'équivalent gratuit d'un environnement de *staging*.

- `--atomic` : si le déploiement échoue, Helm revient automatiquement à la version précédente.
- Un secret `docker-registry` (`ghcr`) permet au cluster de tirer les images, même si le package est privé.
- En cas d'échec, l'étape « Diagnostic » affiche pods, événements et logs.

---

## 4. Étape 3 — Voir et utiliser les images publiées

Après un pipeline vert sur `main` : page du dépôt → **Packages** (colonne de droite). Vous y
voyez `shopflow-api` et `shopflow-web`.

```bash
docker pull ghcr.io/<votre-user>/shopflow-api:latest
```
Télécharge l'image construite par la CI (si le package est privé : `docker login ghcr.io` avec
un token ayant le droit `read:packages`).

Pour rendre un package public : page du package → *Package settings* → *Change visibility*.

---

## 5. Étape 4 — Protéger la branche `main` (bonne pratique d'équipe)

**Settings → Branches → Add branch ruleset** (ou *Branch protection rule*) sur `main` :
- ☑ *Require a pull request before merging* : plus de push direct sur `main` ;
- ☑ *Require status checks to pass* : sélectionnez `Backend — build & tests`,
  `Frontend — build & tests` et `Infra — validation...`.

Nouveau flux de travail :

```bash
git switch -c feat/tri-catalogue
```
Crée une branche et bascule dessus (`switch -c` = *create*).

```bash
git add . && git commit -m "feat: tri du catalogue par prix"
```
```bash
git push -u origin feat/tri-catalogue
```
Sur GitHub, ouvrez une **Pull Request**. La CI tourne et le bouton *Merge* n'est disponible
que si tout est vert. Après le merge, le pipeline complet tourne sur `main`.

---

## 6. Étape 5 — Dependabot : mises à jour automatiques (gratuit)

Le fichier [`.github/dependabot.yml`](../.github/dependabot.yml) est déjà dans le projet. Il surveille 4
écosystèmes : Maven, npm, les images Docker de base et les actions GitHub.

Chaque semaine, Dependabot ouvre des Pull Requests de mise à jour, testées par votre CI.
Vérifiez qu'il est actif dans *Settings → Code security*.

---

## 7. Équivalent GitLab CI (pour la culture)

```yaml
stages: [test, build, deploy]
backend-test:
  stage: test
  image: eclipse-temurin:21-jdk
  services: [docker:dind]
  script: [cd backend, ./mvnw -B verify]
build-api:
  stage: build
  image: docker:27
  services: [docker:dind]
  rules: [{ if: '$CI_COMMIT_BRANCH == "main"' }]
  script:
    - docker login -u $CI_REGISTRY_USER -p $CI_REGISTRY_PASSWORD $CI_REGISTRY
    - docker build -t $CI_REGISTRY_IMAGE/api:$CI_COMMIT_SHORT_SHA backend
    - docker push $CI_REGISTRY_IMAGE/api:$CI_COMMIT_SHORT_SHA
```
Mêmes concepts : *stages* ≈ `needs`, *rules* ≈ `if`, `$CI_REGISTRY` ≈ GHCR.

---

## 8. Bonnes pratiques récapitulées

- **Build once, deploy many** : une seule image par commit, promue d'environnement en environnement.
- Tags immuables (SHA) pour déployer, jamais `latest`.
- Moindre privilège (`permissions:`), aucun secret long terme (le `GITHUB_TOKEN` est éphémère).
- Échouer vite : tests en parallèle, images seulement si tout est vert.
- Valider l'IaC dans la CI, scanner les images, protéger `main`.
- Déploiement atomique avec rollback automatique.

## 🏋️ Exercices

1. Cassez volontairement un test, poussez sur une branche, ouvrez une PR : constatez que le merge est bloqué.
2. Ajoutez un badge de statut au README :
   `![CI](https://github.com/<user>/shopflow/actions/workflows/ci.yml/badge.svg)`.
3. Ajoutez **CodeQL** (analyse de sécurité du code, gratuite pour les dépôts publics) via
   *Security → Code scanning → Configure*.
4. Ajoutez un job qui ne s'exécute que sur un tag `v*` (`on: push: tags: ['v*']`) et qui crée une
   *GitHub Release*.

## ✅ Checklist

- [ ] Le dépôt est sur GitHub et le pipeline est vert
- [ ] Les packages `shopflow-api` et `shopflow-web` apparaissent sur GHCR
- [ ] Le job `deploy-e2e` réussit (déploiement Kubernetes de test)
- [ ] `main` est protégée et exige des checks verts
- [ ] Je sais expliquer : CI ou CD, `needs`, `matrix`, `GITHUB_TOKEN`, pourquoi des tags SHA

➡️ Chapitre suivant : [06 — Kubernetes & Helm](06-kubernetes-helm.md)
