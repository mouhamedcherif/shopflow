# 07 — Terraform : l'infrastructure décrite par du code

**Objectif :** recréer automatiquement, en **une commande**, tout ce que vous avez fait à la main
au chapitre 06 : cluster kind à 3 nœuds, Traefik, metrics-server et namespace sécurisé.
**Fichiers :** [`infra/terraform/`](../infra/terraform).

---

## 1. Rôle de Terraform

Au chapitre 06, vous avez tapé une dizaine de commandes dans un ordre précis. Problèmes :
c'est long, on peut se tromper, un collègue fera différemment, et personne ne sait exactement
ce qui est installé.

**Terraform** décrit l'infrastructure dans des fichiers `.tf` (langage **HCL**) :
- **déclaratif** : on décrit le résultat voulu, Terraform calcule les actions ;
- **versionné** dans Git, relu en Pull Request comme du code ;
- **reproductible** : `terraform apply` donne le même résultat partout ;
- **multi-fournisseurs** : AWS, Azure, GCP, Kubernetes, Helm, GitHub, Docker... via des *providers*.

| Concept | Explication |
|---|---|
| **Provider** | Plugin qui sait parler à une API. Ici : `tehcyx/kind`, `hashicorp/helm`, `hashicorp/kubernetes` |
| **Resource** | Un objet à créer (`kind_cluster`, `helm_release`, `kubernetes_namespace_v1`) |
| **Variable** | Paramètre d'entrée (`var.worker_count`) |
| **Output** | Valeur affichée ou exportée après l'application |
| **State** (`terraform.tfstate`) | La « mémoire » de Terraform : ce qu'il a créé et avec quels identifiants |
| **Plan** | La liste des changements calculés (créer, modifier, détruire) **avant** de les faire |
| **Dépendances** | Déduites des références (`kind_cluster.this.endpoint`) ou explicites (`depends_on`) |

> 💡 **Terraform ou OpenTofu ?** Terraform est gratuit pour cet usage (licence BSL). **OpenTofu**
> est son *fork* 100 % open source, maintenu par la Linux Foundation : mêmes fichiers, même
> syntaxe, commande `tofu` au lieu de `terraform`. Les deux fonctionnent avec ce projet.

---

## 2. Étape 1 — Installer Terraform

```bash
curl -fsSLo terraform.zip https://releases.hashicorp.com/terraform/1.14.0/terraform_1.14.0_linux_amd64.zip
```
Télécharge l'archive officielle (`-o` choisit le nom du fichier).

```bash
unzip terraform.zip terraform && sudo install -m 0755 terraform /usr/local/bin/terraform && rm terraform terraform.zip
```
```bash
terraform version
```

Extension VS Code conseillée : *HashiCorp Terraform* (coloration, autocomplétion, formatage).

---

## 3. Étape 2 — Lire le code, fichier par fichier

Convention : un fichier par rôle.

### `versions.tf` — versions et providers
```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    kind       = { source = "tehcyx/kind",          version = "~> 0.13" }
    helm       = { source = "hashicorp/helm",       version = "~> 3.0" }
    kubernetes = { source = "hashicorp/kubernetes", version = "~> 3.0" }
  }
  backend "local" { path = "terraform.tfstate" }
}
```
- `source` : où télécharger le provider (le *Terraform Registry*).
- `~> 3.0` : toute version **3.x** (≥ 3.0 et < 4.0), avec les correctifs mais sans changement
  majeur cassant.
- `backend "local"` : le *state* est un fichier local. **En équipe**, on le stocke à distance
  (S3, GitLab, Terraform Cloud) avec **verrouillage**, pour que deux personnes ne modifient pas
  l'infrastructure en même temps.

### `variables.tf` — les paramètres
```hcl
variable "worker_count" {
  type    = number
  default = 2
  validation {
    condition     = var.worker_count >= 0 && var.worker_count <= 3
    error_message = "worker_count doit être compris entre 0 et 3 (limite de RAM d'un PC)."
  }
}
```
Chaque variable a un type, une description, une valeur par défaut, et éventuellement une
**validation** qui refuse les valeurs absurdes avant toute action.

### `providers.tf` — la connexion aux API
```hcl
provider "helm" {
  kubernetes = {
    host                   = kind_cluster.this.endpoint
    client_certificate     = kind_cluster.this.client_certificate
    ...
  }
}
```
Les providers Helm et Kubernetes utilisent les identifiants **produits** par la ressource
`kind_cluster`. Terraform comprend donc qu'il doit d'abord créer le cluster.

### `main.tf` — les ressources

| Ressource | Ce qu'elle crée | Commande manuelle équivalente (chapitre 06) |
|---|---|---|
| `kind_cluster.this` | Cluster avec 1 control-plane + N workers, port 30080 → 8081 | `kind create cluster --config ...` |
| `kubernetes_labels.control_plane_ingress_ready` | Label `ingress-ready=true` sur le control-plane | (label dans la config kind) |
| `helm_release.traefik` | L'Ingress Controller | `helm install traefik ...` |
| `helm_release.metrics_server` | Les métriques CPU/RAM | `helm install metrics-server ...` |
| `kubernetes_namespace_v1.app` | Namespace `shopflow` avec Pod Security `restricted` | `kubectl create namespace` + `kubectl label` |

Deux techniques HCL à retenir :
```hcl
dynamic "node" {
  for_each = range(var.worker_count)   # génère N blocs "node" selon la variable
  content { role = "worker" }
}
```
```hcl
values = [yamlencode({                 # écrit les values Helm en HCL, convertis en YAML
  service = { spec = { type = "NodePort" } }   # chart traefik >= 43
  ...
})]
```

### `outputs.tf` — les sorties
Affiche le contexte kubectl, l'URL de l'application et le namespace après l'`apply`.

---

## 4. Étape 3 — Le cycle de vie Terraform

```bash
cd infra/terraform
```

```bash
terraform init
```
**Initialise** le dossier : télécharge les providers dans `.terraform/` et crée le fichier de
verrouillage `.terraform.lock.hcl`. Ce fichier **se commite** : il fige les versions exactes
des providers pour toute l'équipe. À relancer quand on ajoute un provider.

```bash
terraform fmt
```
Reformate les fichiers au style officiel. `terraform fmt -check` (utilisé en CI) échoue si un
fichier est mal formaté.

```bash
terraform validate
```
Vérifie la syntaxe et la cohérence (types, références), sans contacter aucune API.

```bash
terraform plan
```
**Calcule** ce qui va changer, sans rien modifier. Lisez la sortie :
- `+` création, `~` modification, `-` destruction, `-/+` remplacement ;
- en bas : `Plan: 5 to add, 0 to change, 0 to destroy.`

**Toujours lire le plan avant d'appliquer.** En entreprise, le plan est posté dans la Pull Request.

```bash
terraform apply
```
Recalcule le plan, l'affiche, demande `yes`, puis crée les ressources **dans l'ordre des
dépendances** (et en parallèle quand c'est possible). Environ 3 à 5 minutes la première fois.

```bash
terraform output
```
Affiche les sorties : `app_url = "http://localhost:8081"`, `kube_context = "kind-shopflow"`...

```bash
kubectl get nodes && kubectl get pods -A
```
Le cluster est identique à celui du chapitre 06, sans une seule commande manuelle.

**Personnaliser sans modifier le code :**
```bash
cp terraform.tfvars.example terraform.tfvars
```
Le fichier `terraform.tfvars` est lu automatiquement (et ignoré par Git). Exemple pour un PC à
8 Go : `worker_count = 0`. Ou en ligne de commande : `terraform apply -var="worker_count=1"`.

---

## 5. Étape 4 — Déployer l'application sur ce cluster

Terraform a préparé la **plateforme**. L'**application** se déploie avec Helm, comme au chapitre 06
(étapes 4 et 6 : `docker build`, `kind load`, `helm upgrade --install`), ou automatiquement avec
Ansible au chapitre 08.

> **Pourquoi ne pas tout faire avec Terraform ?** On *pourrait* déployer l'application avec un
> `helm_release`. Mais l'infrastructure change rarement, alors que l'application est déployée
> plusieurs fois par jour par la CI. On sépare donc les cycles de vie : Terraform pour la
> plateforme, Helm (via CI ou Ansible) pour l'application.

---

## 6. Étape 5 — Comprendre le state et la dérive

```bash
terraform state list
```
Liste les ressources que Terraform gère.

```bash
terraform state show helm_release.traefik
```
Détaille une ressource telle qu'enregistrée dans le state.

**Expérience de « dérive » (*drift*)** : quelqu'un modifie l'infrastructure à la main.

```bash
kubectl label namespace shopflow pod-security.kubernetes.io/enforce-
```
Retire le label de sécurité (le `-` final supprime un label).

```bash
terraform plan
```
Terraform détecte l'écart : `~ update in-place` sur `kubernetes_namespace_v1.app`. `terraform apply`
remet le label. **C'est pour cela qu'on ne modifie jamais à la main une infrastructure gérée
par Terraform.**

> ⚠️ Le `terraform.tfstate` peut contenir des secrets (ici les certificats du cluster). Il est
> dans `.gitignore` : ne le commitez **jamais**.

---

## 7. Étape 6 — Détruire

```bash
terraform destroy
```
Affiche le plan de destruction, demande `yes`, puis supprime tout dans l'ordre inverse des
dépendances. Libère la RAM de votre PC. `terraform apply` recrée tout à l'identique.

C'est l'un des plus grands atouts de l'IaC : des **environnements jetables**.

---

## 8. Et sur AWS ? (pour plus tard)

La méthode est **exactement la même** ; seuls les providers et les ressources changent :

```hcl
provider "aws" { region = "eu-west-3" }

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  cidr    = "10.0.0.0/16"
  ...
}
module "eks" {
  source     = "terraform-aws-modules/eks/aws"
  subnet_ids = module.vpc.private_subnets
  ...
}
```
Même cycle : `init → plan → apply → destroy`. Voir le chapitre 09 pour la correspondance complète.

---

## 9. Bonnes pratiques récapitulées

- Versions de Terraform et des providers épinglées ; `.terraform.lock.hcl` commité.
- Un fichier par rôle (`versions`, `providers`, `variables`, `main`, `outputs`).
- Variables typées, documentées et validées ; `*.tfvars` hors Git s'ils contiennent des secrets.
- Toujours `plan` avant `apply` ; `fmt -check` et `validate` en CI.
- State distant et verrouillé en équipe ; jamais commité ; jamais de modification manuelle.
- Séparer la plateforme (Terraform) de l'application (Helm/CI).
- Code réutilisable sous forme de **modules** (dossier `modules/` avec ses `variables` et `outputs`).

## 🏋️ Exercices

1. Ajoutez une variable `install_metrics_server` (bool) et utilisez `count = var.install_metrics_server ? 1 : 0`
   sur la ressource.
2. Ajoutez un output `kubeconfig_path` et un output `nodes` qui liste les noms des nœuds.
3. Transformez la partie « add-ons » (Traefik + metrics-server) en **module** `modules/addons/`,
   appelé depuis `main.tf`.
4. Installez OpenTofu et refaites `init/plan/apply` avec `tofu` : constatez que rien ne change.
5. Ajoutez un `helm_release` pour *kube-prometheus-stack* (attention : environ 1,5 Go de RAM).

## ✅ Checklist

- [ ] `terraform apply` crée cluster + Traefik + metrics-server + namespace
- [ ] `terraform destroy` puis `apply` recrée tout à l'identique
- [ ] J'ai observé une dérive avec `terraform plan`
- [ ] Je sais expliquer : provider, resource, state, plan, idempotence, `depends_on`, pourquoi un state distant

➡️ Chapitre suivant : [08 — Ansible](08-ansible.md)
