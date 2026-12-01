# 08 — Ansible : automatiser la configuration et le déploiement

**Objectif :** avec Ansible, (1) installer automatiquement tous les outils du projet sur une
machine, et (2) construire et déployer ShopFlow sur le cluster en une commande, avec test final.
**Fichiers :** [`infra/ansible/`](../infra/ansible).

---

## 1. Rôle d'Ansible, et la différence avec Terraform

| | **Terraform** | **Ansible** |
|---|---|---|
| Question | « **Quelle infrastructure** doit exister ? » | « **Comment configurer** les machines et **dérouler** des opérations ? » |
| Style | Déclaratif + *state* | Procédural (liste ordonnée de tâches), idempotent, **sans state** |
| Exemples | Créer un cluster, un réseau, une base | Installer des paquets, déposer des fichiers, déployer une application, *runbooks* |
| Dans ShopFlow | Cluster kind + add-ons | Outils du poste + build/déploiement/test de l'application |

Ils se complètent : en entreprise, Terraform crée les serveurs et Ansible les configure.

**Atouts d'Ansible :** sans agent (il se connecte en SSH ou en local), lisible (YAML), et des
milliers de **modules** prêts à l'emploi (`apt`, `get_url`, `uri`, `kubernetes.core.helm`...).

| Concept | Explication | Dans ShopFlow |
|---|---|---|
| **Inventaire** | Liste des machines à gérer, regroupées | [`inventory.ini`](../infra/ansible/inventory.ini) : `localhost` dans le groupe `workstation` |
| **Module** | Unité d'action (installer un paquet, télécharger un fichier...) | `ansible.builtin.apt`, `get_url`, `uri`, `kubernetes.core.helm` |
| **Tâche** | Un appel de module avec ses paramètres | « Installer kubectl » |
| **Rôle** | Ensemble réutilisable de tâches, variables par défaut, fichiers | `roles/tools`, `roles/deploy` |
| **Playbook** | Associe des hôtes à des rôles/tâches | `playbooks/setup-tools.yml`, `deploy.yml` |
| **Variables** | `defaults/` (faible priorité), `group_vars/`, `-e` (priorité maximale) | `kubectl_version`, `image_tag` |
| **Vault** | Chiffrement des secrets dans des fichiers | `vault.yml` |
| **Collection** | Paquet de modules distribué via Ansible Galaxy | `kubernetes.core` |
| **Idempotence** | Relancer ne change rien si l'état est déjà bon (`ok` au lieu de `changed`) | Toutes les tâches de `tools` |

---

## 2. Étape 1 — Installer Ansible

```bash
sudo apt install -y pipx && pipx ensurepath
```
**pipx** installe des outils Python chacun dans son environnement isolé (sans polluer le Python
du système). `ensurepath` ajoute `~/.local/bin` au `PATH` : rouvrez le terminal ensuite.

```bash
pipx install ansible-core
```
Installe le cœur d'Ansible (`ansible`, `ansible-playbook`, `ansible-galaxy`, `ansible-vault`).

```bash
cd infra/ansible
```
```bash
ansible-galaxy collection install -r requirements.yml
```
Installe les collections listées dans [`requirements.yml`](../infra/ansible/requirements.yml)
(ici `kubernetes.core`, qui fournit le module `helm`).

```bash
ansible --version
```
Affiche la version, et surtout le fichier de config utilisé : `config file = .../infra/ansible/ansible.cfg`.

**[`ansible.cfg`](../infra/ansible/ansible.cfg)** est lu automatiquement quand on lance Ansible
depuis ce dossier : il indique l'inventaire et le dossier des rôles, ce qui évite de les répéter
à chaque commande.

---

## 3. Étape 2 — L'inventaire et un premier test

```ini
[workstation]
localhost ansible_connection=local
```
- `[workstation]` : un **groupe**.
- `ansible_connection=local` : exécuter directement sur cette machine, sans SSH.
- Pour un vrai serveur : `web1 ansible_host=192.168.1.10 ansible_user=ubuntu` (connexion SSH).

```bash
ansible all -m ping
```
Commande *ad hoc* : exécute le module `ping` (qui teste qu'Ansible et Python fonctionnent sur
la cible, et non un ping réseau) sur `all` (tous les hôtes). Réponse : `localhost | SUCCESS => "pong"`.

```bash
ansible workstation -m setup -a "filter=ansible_distribution*"
```
Le module `setup` collecte les **facts** (informations sur la machine) ; `-a` passe des
arguments. Les rôles utilisent ces facts, par exemple `ansible_facts['architecture']` pour
télécharger le bon binaire (amd64 ou arm64).

---

## 4. Étape 3 — Le rôle `tools` : installer les outils du projet

Fichiers : [`roles/tools/defaults/main.yml`](../infra/ansible/roles/tools/defaults/main.yml) (versions)
et [`roles/tools/tasks/main.yml`](../infra/ansible/roles/tools/tasks/main.yml).

```yaml
- name: Installer kubectl {{ kubectl_version }}
  ansible.builtin.get_url:
    url: "https://dl.k8s.io/release/{{ kubectl_version }}/bin/linux/{{ tool_arch }}/kubectl"
    checksum: "sha256:https://dl.k8s.io/release/{{ kubectl_version }}/bin/linux/{{ tool_arch }}/kubectl.sha256"
    dest: "{{ install_dir }}/kubectl"
    mode: "0755"
  become: true
```
| Élément | Explication |
|---|---|
| `name` | Description affichée pendant l'exécution (soignez-la : c'est votre documentation) |
| `ansible.builtin.get_url` | Nom complet du module (*FQCN*) : collection + module |
| `{{ kubectl_version }}` | Variable Jinja2, définie dans `defaults/main.yml` |
| `checksum: sha256:<url>` | Vérifie l'intégrité du fichier téléchargé (sécurité **et** idempotence : si le fichier présent a déjà le bon hash, rien n'est téléchargé) |
| `become: true` | Exécute avec `sudo` (pour écrire dans `/usr/local/bin`) |

Autres techniques du rôle :
- `apt` avec `cache_valid_time: 3600` : ne rafraîchit l'index qu'une fois par heure ;
- `command` + `register` + `changed_when: false` : lit une version sans prétendre avoir changé quelque chose ;
- `when:` : n'installe Helm ou Terraform que si la version attendue n'est pas déjà là ;
- `block:` : regroupe des tâches qui partagent `when` et `become`.

```bash
ansible-playbook playbooks/setup-tools.yml --ask-become-pass
```
- `ansible-playbook` exécute un playbook.
- `--ask-become-pass` (ou `-K`) demande votre mot de passe `sudo`.
- Sortie : chaque tâche affiche `ok` (rien à faire), `changed` (modifié) ou `failed`, puis le
  **PLAY RECAP** final.

**Testez l'idempotence** : relancez exactement la même commande. Le récapitulatif doit afficher
`changed=0`. C'est la preuve que vos tâches sont idempotentes.

```bash
ansible-playbook playbooks/setup-tools.yml -K --check --diff
```
- `--check` : mode **simulation** (*dry-run*), rien n'est modifié.
- `--diff` : montre les différences qui seraient appliquées.

---

## 5. Étape 4 — Les secrets avec Ansible Vault

Le rôle `deploy` a besoin du mot de passe de la base, du secret JWT et du mot de passe admin.
Ils sont lus dans [`group_vars/all/main.yml`](../infra/ansible/group_vars/all/main.yml) :

```yaml
shopflow_db_password: "{{ vault_db_password | default('local-db-password') }}"
```
Le filtre `default()` fournit une valeur de démonstration si le coffre n'existe pas. Pour de
vrais secrets :

```bash
cp group_vars/all/vault.yml.example group_vars/all/vault.yml
```
Éditez `vault.yml` avec vos valeurs (générez le secret JWT avec `openssl rand -base64 48`).

```bash
ansible-vault encrypt group_vars/all/vault.yml
```
Chiffre le fichier en AES-256 avec un mot de passe que vous choisissez. Faites `cat` dessus : il est illisible.

```bash
ansible-vault view group_vars/all/vault.yml
```
Affiche le contenu déchiffré (`ansible-vault edit` pour modifier).

Convention : préfixer les variables chiffrées par `vault_` et les référencer depuis un fichier
en clair. On voit ainsi quelles variables existent, sans voir leurs valeurs.

---

## 6. Étape 5 — Le rôle `deploy` : construire, charger, déployer, vérifier

Prérequis : le cluster créé par Terraform au chapitre 07 (`terraform apply`).

Fichier : [`roles/deploy/tasks/main.yml`](../infra/ansible/roles/deploy/tasks/main.yml). Les étapes :

| # | Tâche | Module | Remarque |
|---|---|---|---|
| 1 | Vérifier que le cluster kind existe | `command` + `failed_when` | Échoue tôt avec un message clair |
| 2 | Construire les 2 images | `command` + `loop` | `loop` répète la tâche pour chaque élément de `images` |
| 3 | Les charger dans kind | `command` + `loop` | `kind load docker-image` |
| 4 | Déployer le chart | **`kubernetes.core.helm`** | Équivalent de `helm upgrade --install --atomic --wait` ; `no_log: true` masque les secrets dans les logs |
| 5 | Redémarrer les pods | `command` | Nécessaire car le tag `local` ne change pas d'un build à l'autre |
| 6 | Attendre la fin du déploiement | `command: kubectl rollout status` | — |
| 7 | **Smoke test** HTTP | `uri` + `retries`/`until` | Réessaie 10 fois toutes les 5 s jusqu'à obtenir HTTP 200 |

```bash
ansible-playbook playbooks/deploy.yml
```
(Ajoutez `--ask-vault-pass` si vous avez créé `vault.yml`.)

Au bout de quelques minutes : `ShopFlow est disponible sur http://localhost:8081`.

**Options utiles :**
| Option | Effet |
|---|---|
| `-e image_tag=v2` | Surcharge une variable (priorité maximale) |
| `-v`, `-vv`, `-vvv` | Logs de plus en plus détaillés (débogage) |
| `--list-tasks` | Liste les tâches sans les exécuter |
| `--start-at-task "Déployer / mettre à jour le chart Helm ShopFlow"` | Reprend à une tâche précise |
| `--syntax-check` | Vérifie la syntaxe (utilisé dans la CI) |

---

## 7. Le parcours complet automatisé

Depuis un PC où seuls Docker, Python et Ansible sont installés :

```bash
cd infra/ansible && ansible-playbook playbooks/setup-tools.yml -K
```
```bash
cd ../terraform && terraform init && terraform apply -auto-approve
```
`-auto-approve` saute la confirmation (à réserver aux environnements jetables et à la CI).

```bash
cd ../ansible && ansible-playbook playbooks/deploy.yml
```

Ou, avec les raccourcis du [`Makefile`](../Makefile) : `make infra` puis `make deploy`.

---

## 8. Bonnes pratiques récapitulées

- Modules dédiés plutôt que `shell`/`command` ; sinon `changed_when`/`creates` pour rester idempotent.
- Noms de modules complets (`ansible.builtin.apt`), noms de tâches explicites.
- Rôles réutilisables avec `defaults/` ; versions épinglées ; vérification des checksums.
- Secrets dans Ansible Vault (ou un gestionnaire de secrets), `no_log: true` sur les tâches sensibles.
- Tester avec `--check --diff`, `--syntax-check` en CI, et `ansible-lint` pour le style.
- Terminer un déploiement par un **test de fumée** automatique.

## 🏋️ Exercices

1. Installez `ansible-lint` (`pipx install ansible-lint`) et corrigez ses remarques.
2. Ajoutez au rôle `tools` l'installation de **k9s** (une interface terminal pour Kubernetes).
3. Ajoutez un playbook `backup.yml` qui exécute `pg_dump` dans `postgres-0` et rapatrie le
   fichier sur votre PC (`kubectl exec` + `kubectl cp`, ou le module `kubernetes.core.k8s_exec`).
4. (Avancé) Créez une VM Ubuntu gratuite avec **Multipass** (`multipass launch -n srv`), ajoutez-la
   à l'inventaire avec une connexion SSH, et lancez `setup-tools.yml` dessus.

## ✅ Checklist

- [ ] `ansible all -m ping` répond `pong`
- [ ] `setup-tools.yml` lancé 2 fois de suite donne `changed=0` la 2ᵉ fois
- [ ] `deploy.yml` déploie et le smoke test passe
- [ ] Je sais expliquer : inventaire, module, rôle, idempotence, Vault, Ansible ou Terraform

➡️ Chapitre suivant : [09 — Exploitation, dépannage et suite](09-exploitation.md)
