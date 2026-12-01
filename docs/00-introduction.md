# 00 — Introduction : ce que nous allons construire

## 1. Le projet ShopFlow

ShopFlow est une boutique en ligne B2B. Elle est volontairement simple fonctionnellement, mais
construite **exactement comme en entreprise** : sécurité, tests, conteneurs, Kubernetes, CI/CD,
Infrastructure as Code.

**Fonctionnalités :**

| Utilisateur | Peut faire |
|---|---|
| Visiteur | Parcourir le catalogue, rechercher, filtrer par catégorie, remplir un panier |
| Client (CUSTOMER) | Créer un compte, se connecter, passer commande, voir/annuler ses commandes |
| Administrateur (ADMIN) | Créer/modifier/supprimer des produits, faire avancer le statut des commandes |

**Cycle de vie d'une commande** (une « machine à états ») :

```
CREATED ──► PAID ──► SHIPPED ──► DELIVERED
   │          │
   └──────────┴──► CANCELLED   (le stock est alors remis à disposition)
```

## 2. Architecture : qui fait quoi ?

```
┌──────────────┐   HTTP/JSON    ┌───────────────────┐   SQL    ┌────────────┐
│  Navigateur  │ ─────────────► │  API Spring Boot  │ ───────► │ PostgreSQL │
│  (Angular)   │ ◄───────────── │  (Java 21)        │ ◄─────── │            │
└──────────────┘   + JWT        └───────────────────┘          └────────────┘
```

- **Frontend (Angular)** : l'interface. C'est du HTML/CSS/JavaScript exécuté *dans le navigateur*.
  Il ne parle jamais directement à la base : il appelle l'API.
- **Backend (Spring Boot)** : le cerveau. Il applique les règles métier (stock, statuts),
  la sécurité (qui a le droit de faire quoi) et parle à la base.
- **PostgreSQL** : la mémoire. Les données survivent aux redémarrages.
- **JWT** : après connexion, l'API donne un « badge » signé (le token). Le navigateur le
  renvoie à chaque requête pour prouver qui il est.

## 3. Le chemin d'apprentissage

On construit l'application, puis on l'emballe et on l'automatise, couche par couche :

```
02 Backend ─► 03 Frontend ─► 04 Docker ─► 05 CI/CD ─► 06 Kubernetes ─► 07 Terraform ─► 08 Ansible ─► 09 Exploitation
   (le code)                  (l'emballer)  (le tester    (le faire      (créer l'infra   (automatiser
                                             à chaque      tourner        par du code)     le reste)
                                             commit)       "comme en prod")
```

Chaque chapitre suit le même plan :
1. **Rôle de l'outil** — pourquoi il existe, quel problème il résout.
2. **Concepts** — le minimum de théorie (20 %).
3. **Pas à pas** — chaque commande, puis ce qu'elle fait (80 %).
4. **Bonnes pratiques** — ce qu'on attend de vous en entreprise.
5. **Exercices** — pour pratiquer seul.
6. **Checklist** — vous ne passez au chapitre suivant que si tout est coché.

## 4. Pourquoi « 100 % gratuit » fonctionne

AWS facture à l'heure (un cluster EKS coûte environ 70 €/mois rien que pour le plan de contrôle,
plus les machines, la base, le NAT...). Or **ce que vous devez apprendre, ce sont les concepts**, et ils sont
identiques en local :

| Concept | En entreprise (AWS) | Ici |
|---|---|---|
| Cluster Kubernetes | EKS | kind |
| Exposer l'application | ALB + Ingress | Traefik + Ingress |
| Base de données managée | RDS | PostgreSQL en StatefulSet |
| Registre d'images | ECR | GHCR (gratuit) |
| Infrastructure as Code | Terraform provider `aws` | Terraform providers `kind`, `helm`, `kubernetes` |
| Configuration | Ansible sur EC2 | Ansible sur votre PC |
| CI/CD | GitHub Actions | GitHub Actions (identique !) |

Les manifestes Kubernetes, le chart Helm, les Dockerfiles et le pipeline sont **réutilisables
tels quels** sur EKS. Seul Terraform changerait de provider (voir chapitre 09).

## 5. Matériel nécessaire

| | Minimum | Recommandé |
|---|---|---|
| RAM | 8 Go | 16 Go |
| Disque libre | 20 Go | 40 Go |
| OS | Windows 10/11 (WSL2), Linux, macOS | — |
| Connexion | Nécessaire pour télécharger images et dépendances | — |

Avec 8 Go de RAM : utilisez `worker_count = 0` au chapitre 07 (un seul nœud Kubernetes) et
arrêtez Docker Compose avant de lancer Kubernetes.

## 6. Organisation du dépôt

```
shopflow/
├── backend/                 # API Spring Boot (chapitre 02)
│   ├── pom.xml              #   dépendances Maven
│   ├── Dockerfile           #   image Docker (chapitre 04)
│   └── src/main/java/com/shopflow/
│       ├── common/          #   gestion d'erreurs partagée
│       ├── config/          #   sécurité, OpenAPI, propriétés
│       ├── user/            #   comptes, authentification JWT
│       ├── catalog/         #   catégories, produits
│       └── order/           #   commandes
├── frontend/                # Application Angular (chapitre 03)
│   ├── Dockerfile
│   ├── nginx/               #   configuration du serveur web
│   └── src/app/
│       ├── core/            #   services, modèles, sécurité, panier
│       └── features/        #   écrans (catalogue, panier, admin...)
├── docker-compose.yml       # Stack locale (chapitre 04)
├── .github/workflows/       # Pipeline CI/CD (chapitre 05)
├── infra/
│   ├── kind/                #   cluster "à la main" (chapitre 06)
│   ├── helm/shopflow/       #   chart Helm (chapitre 06)
│   ├── terraform/           #   Infrastructure as Code (chapitre 07)
│   └── ansible/             #   automatisation (chapitre 08)
├── Makefile                 # raccourcis
└── docs/                    # ce guide
```

> **Organisation « par fonctionnalité »** : dans `backend/`, le code est rangé par domaine
> métier (`catalog`, `order`...) et non par type technique (`controllers`, `services`...).
> Quand on travaille sur les commandes, tout est au même endroit, et un domaine peut plus
> tard devenir un microservice.

## 7. Petit glossaire

| Terme | Définition simple |
|---|---|
| **API REST** | Un serveur qui expose des URL (`GET /api/products`) et répond en JSON |
| **JWT** | JSON Web Token : jeton signé qui prouve l'identité de l'utilisateur |
| **ORM / JPA** | Outil qui transforme des objets Java en lignes SQL et inversement |
| **Migration** | Script SQL versionné qui fait évoluer le schéma de la base |
| **Image Docker** | Paquet figé contenant une application + tout ce qu'il faut pour la lancer |
| **Conteneur** | Une image en cours d'exécution, isolée du reste de la machine |
| **Pod** | La plus petite unité Kubernetes : un ou plusieurs conteneurs |
| **Chart Helm** | Un « paquet » d'application Kubernetes, paramétrable |
| **IaC** | Infrastructure as Code : décrire l'infrastructure dans des fichiers versionnés |
| **Idempotent** | Lancer 1 fois ou 10 fois donne le même résultat |
| **CI/CD** | Intégration et Déploiement Continus : tester et livrer automatiquement |

➡️ Chapitre suivant : [01 — Installer son poste](01-installation-poste.md)
