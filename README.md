# ShopFlow — Projet fil rouge Full-Stack & DevOps (100 % gratuit)

Plateforme e-commerce construite **de A à Z** avec une stack d'entreprise, sans compte AWS
et sans dépenser un centime : tout tourne sur votre PC, et la CI/CD sur GitHub (gratuit).

```
 Navigateur ──► http://localhost:8081
                     │
            ┌────────▼─────────┐   Cluster Kubernetes local "kind" (créé par Terraform)
            │ Traefik (Ingress)│
            └───┬─────────┬────┘
           /api │         │ /
       ┌────────▼───┐ ┌───▼──────────┐
       │ shopflow-api│ │ shopflow-web │   Deployments + HPA + PDB (Helm)
       │ Spring Boot │ │ Nginx+Angular│
       └──────┬──────┘ └──────────────┘
              │
       ┌──────▼──────┐
       │ PostgreSQL  │   StatefulSet + volume persistant
       └─────────────┘

 GitHub Actions : tests ─► images Docker ─► GHCR ─► déploiement de test sur kind
 Ansible       : installe les outils, construit, déploie, vérifie
```

## Stack

| Domaine | Outils |
|---|---|
| Backend | Java 21, Spring Boot 3.5 (Web, Data JPA, Security + JWT, Validation, Actuator), Flyway, PostgreSQL |
| Frontend | Angular 22 (standalone, signals, zoneless), RxJS, Angular Material |
| Tests | JUnit 5, AssertJ, Testcontainers, Vitest |
| Conteneurs | Docker (multi-stage builds), Docker Compose |
| Orchestration | Kubernetes (kind), Helm, Traefik, metrics-server |
| IaC | Terraform (cluster + add-ons), Ansible (poste de travail + déploiement) |
| CI/CD | GitHub Actions, GitHub Container Registry (GHCR), Trivy |

## Équivalences AWS → gratuit

| Service AWS (payant) | Remplacement local (gratuit) | Rôle |
|---|---|---|
| EKS | **kind** (Kubernetes in Docker) | Cluster Kubernetes |
| ALB | **Traefik** (Ingress Controller) | Point d'entrée HTTP, routage /api |
| RDS PostgreSQL | **PostgreSQL en StatefulSet** | Base de données |
| ECR | **GHCR** (ghcr.io) ou `kind load` | Registre d'images |
| S3 + CloudFront | **Nginx** dans un conteneur | Héberger le front Angular |
| Secrets Manager | Secret Kubernetes + Ansible Vault | Secrets |
| CloudWatch | Actuator + `/actuator/prometheus` | Santé et métriques |
| CodePipeline | **GitHub Actions** | CI/CD |

Les concepts sont identiques : le jour où vous aurez un compte AWS, seules les cibles changent.

## Le guide (à suivre dans l'ordre)

| # | Chapitre | Vous apprendrez |
|---|---|---|
| 00 | [Introduction](docs/00-introduction.md) | Le projet, l'architecture, le vocabulaire |
| 01 | [Installer son poste](docs/01-installation-poste.md) | WSL2, Git, Docker, Java, Node, VS Code |
| 02 | [Backend Spring Boot](docs/02-backend-spring-boot.md) | API REST, JPA, Flyway, JWT, tests |
| 03 | [Frontend Angular](docs/03-frontend-angular.md) | Signals, RxJS, Material, intercepteurs |
| 04 | [Docker & Compose](docs/04-docker.md) | Images multi-stage, orchestration locale |
| 05 | [CI/CD GitHub Actions](docs/05-ci-cd-github-actions.md) | Pipeline, GHCR, scan de sécurité |
| 06 | [Kubernetes & Helm](docs/06-kubernetes-helm.md) | Cluster kind, kubectl, chart Helm |
| 07 | [Terraform](docs/07-terraform.md) | Infrastructure as Code |
| 08 | [Ansible](docs/08-ansible.md) | Automatisation de la configuration et du déploiement |
| 09 | [Exploitation](docs/09-exploitation.md) | Scaling, résilience, dépannage, aller plus loin |
| 10 | [Questions d'entretien](docs/10-questions-entretien.md) | Préparer les entretiens techniques |

## Démarrage rapide (si vous avez déjà tous les outils)

```bash
cp .env.example .env
```
```bash
docker compose up -d --build
```
Ouvrez http://localhost:4200 — compte admin : `admin@shopflow.local` / `Admin123!`

Version Kubernetes :
```bash
make infra
```
```bash
make deploy
```
Ouvrez http://localhost:8081
