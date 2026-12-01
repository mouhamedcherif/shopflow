# 01 — Installer son poste de travail (gratuitement)

**Objectif :** avoir une machine prête avec Git, Docker, Java 21, Node.js 22 et un éditeur.
**Durée :** 1 à 2 heures.

Tous les outils de ce chapitre sont gratuits et open source (ou gratuits pour un usage personnel).

---

## 1. Windows : installer WSL2 (Linux dans Windows)

> Vous êtes sous Linux (Ubuntu/Debian) ? Passez à l'étape 2.
> Sous macOS ? Utilisez Homebrew (`brew install git openjdk@21 node@22`) et Docker Desktop ou
> Colima, puis passez à l'étape 6.

**Rôle de WSL2 :** les outils DevOps (Docker, Kubernetes, Ansible) sont conçus pour Linux.
WSL2 (Windows Subsystem for Linux) fait tourner un vrai noyau Linux dans Windows, sans machine
virtuelle à gérer. En entreprise, les serveurs sont presque tous sous Linux : autant travailler
dans le même environnement.

Ouvrez **PowerShell en administrateur** :

```powershell
wsl --install -d Ubuntu-24.04
```
- `wsl --install` active les fonctionnalités Windows nécessaires et télécharge le noyau Linux.
- `-d Ubuntu-24.04` choisit la distribution Ubuntu 24.04 LTS (support long terme).
- Redémarrez Windows si demandé. Au premier lancement d'« Ubuntu », choisissez un nom
  d'utilisateur et un mot de passe Linux (c'est celui que demandera `sudo`).

**Limiter la RAM utilisée par WSL** : créez le fichier `C:\Users\<vous>\.wslconfig` :

```ini
[wsl2]
memory=8GB
processors=4
```
- `memory` : plafond de RAM pour Linux (mettez environ la moitié de votre RAM).
- Appliquez avec `wsl --shutdown` dans PowerShell, puis rouvrez Ubuntu.

> **Règle d'or WSL :** travaillez dans le système de fichiers Linux (`~/projets/...`),
> **jamais** dans `/mnt/c/...`. Les accès à `/mnt/c` sont 5 à 10 fois plus lents (Maven, npm
> et Docker deviennent très lents).

Toutes les commandes suivantes se tapent **dans le terminal Ubuntu**.

---

## 2. Mettre le système à jour

```bash
sudo apt update && sudo apt upgrade -y
```
- `sudo` : exécute la commande en administrateur (root).
- `apt update` : télécharge la liste à jour des paquets disponibles.
- `apt upgrade -y` : installe les mises à jour ; `-y` répond « oui » automatiquement.
- `&&` : n'exécute la 2ᵉ commande que si la 1ʳᵉ a réussi.

```bash
sudo apt install -y git curl unzip make openssl ca-certificates
```
| Paquet | Rôle |
|---|---|
| `git` | Gestion de versions du code |
| `curl` | Faire des requêtes HTTP en ligne de commande (tester l'API) |
| `unzip` | Décompresser des archives |
| `make` | Lancer les raccourcis du `Makefile` |
| `openssl` | Générer des secrets aléatoires |
| `ca-certificates` | Certificats racine pour les connexions HTTPS |

---

## 3. Git

**Rôle :** Git enregistre l'historique de chaque modification du code. C'est la base de toute
collaboration et de la CI/CD (chaque `push` déclenchera le pipeline au chapitre 05).

```bash
git config --global user.name "Prénom Nom"
```
```bash
git config --global user.email "vous@example.com"
```
```bash
git config --global init.defaultBranch main
```
- `--global` : la configuration s'applique à tous vos projets (fichier `~/.gitconfig`).
- `user.name` / `user.email` : signent vos commits (utilisez l'email de votre compte GitHub).
- `init.defaultBranch main` : la branche principale s'appellera `main` (convention actuelle).

**Créez un compte GitHub gratuit** sur https://github.com : il servira au chapitre 05.

---

## 4. Docker Engine (gratuit, open source)

**Rôle :** Docker exécute des **conteneurs** : des applications emballées avec tout ce dont
elles ont besoin. PostgreSQL, notre API, notre front et même les nœuds Kubernetes (kind)
tourneront dans des conteneurs.

> Alternative : **Docker Desktop** (gratuit pour un usage personnel, l'éducation et les petites
> entreprises) avec l'intégration WSL2 activée. Si vous l'utilisez, sautez cette étape.

On installe Docker Engine depuis le dépôt officiel de Docker :

```bash
sudo install -m 0755 -d /etc/apt/keyrings
```
Crée le dossier qui stocke les clés de signature des dépôts (`-m 0755` = droits de lecture pour tous).

```bash
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
```
Télécharge la clé publique de Docker : `apt` vérifiera que les paquets viennent bien de Docker.
`-f` échoue en cas d'erreur HTTP, `-s` mode silencieux, `-S` affiche quand même les erreurs, `-L` suit les redirections.

```bash
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```
Ajoute le dépôt Docker à la liste des sources d'`apt`.
`$(dpkg --print-architecture)` donne `amd64` ou `arm64` ; `$VERSION_CODENAME` donne `noble` pour Ubuntu 24.04.

```bash
sudo apt update && sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```
| Paquet | Rôle |
|---|---|
| `docker-ce` | Le démon Docker (le service qui gère les conteneurs) |
| `docker-ce-cli` | La commande `docker` |
| `containerd.io` | Le moteur bas niveau qui exécute réellement les conteneurs |
| `docker-buildx-plugin` | Le constructeur d'images moderne (BuildKit) |
| `docker-compose-plugin` | La commande `docker compose` (chapitre 04) |

```bash
sudo usermod -aG docker $USER
```
Ajoute votre utilisateur au groupe `docker` pour utiliser Docker **sans `sudo`**.
`-aG` = *append* au *Group* (sans retirer vos autres groupes). **Fermez et rouvrez le terminal**
(ou `wsl --shutdown` sous Windows) pour que ce soit pris en compte.

Vérifiez :
```bash
docker run --rm hello-world
```
- `docker run` télécharge l'image `hello-world` puis lance un conteneur.
- `--rm` supprime le conteneur à la fin.
- Vous devez voir « Hello from Docker! ».

> Si `docker` répond « Cannot connect to the Docker daemon » sous WSL : lancez
> `sudo service docker start`. Sur les WSL récents, systemd démarre Docker automatiquement.

---

## 5. Java 21 (JDK)

**Rôle :** le JDK (Java Development Kit) compile et exécute notre backend Spring Boot.
Java 21 est une version **LTS** (support long terme), donc le choix standard en entreprise.

```bash
sudo apt install -y openjdk-21-jdk
```
```bash
java -version
```
Doit afficher `openjdk version "21..."`.

> **Maven** (l'outil de build Java) n'a pas besoin d'être installé : le projet contient le
> **Maven Wrapper** (`./mvnw`) qui télécharge automatiquement la bonne version. Tous les
> développeurs et la CI utilisent ainsi exactement la même version.

---

## 6. Node.js 22 (via nvm)

**Rôle :** Node.js exécute les outils du frontend (le CLI Angular, le compilateur TypeScript,
les tests). Le code Angular final, lui, tourne dans le navigateur.

On passe par **nvm** (Node Version Manager), qui permet d'avoir plusieurs versions de Node
et d'éviter les `sudo npm`.

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```
Télécharge et exécute le script d'installation de nvm (il ajoute nvm à votre `~/.bashrc`).

```bash
source ~/.bashrc
```
Recharge la configuration du terminal pour que la commande `nvm` soit disponible.

```bash
nvm install 22
```
Installe la dernière version de Node 22 (LTS) et la définit par défaut.

```bash
node -v && npm -v
```
Affiche les versions (`v22.x` et `10.x` ou plus).

---

## 7. Éditeur de code

- **VS Code** (gratuit) + extensions : *WSL*, *Extension Pack for Java*, *Spring Boot Extension
  Pack*, *Angular Language Service*, *Docker*, *Kubernetes*, *HashiCorp Terraform*, *Ansible*.
  Sous WSL, ouvrez un dossier avec `code .` depuis le terminal Ubuntu.
- Ou **IntelliJ IDEA Community** (gratuit) pour le Java.

---

## 8. Récupérer ou créer le projet

Deux façons de suivre ce guide :

**Option A — Reconstruire vous-même (recommandé pour apprendre).** Créez un dossier vide et
suivez les chapitres 02 et 03, qui expliquent comment générer et écrire chaque fichier. Gardez
le code fourni à côté pour comparer.

```bash
mkdir -p ~/projets/shopflow && cd ~/projets/shopflow && git init
```
- `mkdir -p` crée le dossier (et ses parents s'ils n'existent pas).
- `cd` entre dans le dossier.
- `git init` crée un dépôt Git vide (dossier caché `.git`).

**Option B — Partir du code complet.** Décompressez l'archive `shopflow.zip` dans
`~/projets/`, puis :

```bash
cd ~/projets/shopflow && git init && git add . && git commit -m "Initial commit"
```
- `git add .` prépare tous les fichiers pour le commit (le `.gitignore` exclut les secrets et
  les dossiers de build).
- `git commit -m "..."` enregistre un instantané avec un message.

---

## ✅ Checklist

- [ ] `git --version` fonctionne
- [ ] `docker run --rm hello-world` affiche « Hello from Docker! » **sans sudo**
- [ ] `docker compose version` affiche une version v2.x
- [ ] `java -version` affiche 21
- [ ] `node -v` affiche v22
- [ ] Le projet est dans `~/projets/shopflow` (et pas dans `/mnt/c`)
- [ ] Vous avez un compte GitHub

➡️ Chapitre suivant : [02 — Backend Spring Boot](02-backend-spring-boot.md)
