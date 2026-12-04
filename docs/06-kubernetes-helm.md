# 06 — Kubernetes & Helm : déployer « comme en production » sur son PC

**Objectif :** créer un cluster Kubernetes local avec **kind**, comprendre chaque objet
Kubernetes, puis déployer ShopFlow avec un **chart Helm**. Dans ce chapitre on fait tout **à la
main** pour comprendre ; aux chapitres 07 et 08, on l'automatise.
**Fichiers :** [`infra/kind/`](../infra/kind), [`infra/helm/shopflow/`](../infra/helm/shopflow).

---

## 1. Rôle des outils

| Outil | Rôle | Équivalent AWS |
|---|---|---|
| **Kubernetes** | Orchestrateur : lance les conteneurs sur plusieurs machines, les redémarre, les met à l'échelle, les met à jour sans coupure | EKS |
| **kind** | *Kubernetes IN Docker* : chaque nœud du cluster est un conteneur Docker. Gratuit et jetable | — |
| **kubectl** | La ligne de commande pour piloter un cluster | — |
| **Helm** | Gestionnaire de paquets Kubernetes : un *chart* = des manifestes paramétrables et versionnés | — |
| **Traefik** | *Ingress Controller* : reçoit le trafic HTTP et le route vers les bons services | ALB |
| **metrics-server** | Mesure CPU/RAM des pods (nécessaire à l'autoscaling) | CloudWatch metrics |

> **Pourquoi Traefik et pas ingress-nginx ?** Le projet communautaire *ingress-nginx* a été retiré
> (fin de maintenance en mars 2026). Traefik est maintenu, gratuit, et utilise la même ressource
> standard `Ingress`.

**Pourquoi Kubernetes alors que Docker Compose marche ?** Compose tourne sur **une** machine et
ne gère ni la haute disponibilité, ni l'autoscaling, ni les mises à jour progressives. Kubernetes
fait tout cela sur des dizaines de machines, avec la même description déclarative.

---

## 2. Les concepts Kubernetes (le minimum vital)

```
                        ┌────────────────────── Cluster ───────────────────────┐
 http://localhost:8081  │  Namespace "shopflow"                                │
        │               │                                                      │
   ┌────▼────┐ Ingress  │   ┌─────────────┐  Service   ┌──────────────────┐    │
   │ Traefik │──/api───►│   │ shopflow-api│──────────► │ Pod  Pod (HPA)   │    │
   │         │──/──────►│   │ shopflow-web│──────────► │ Pod  Pod         │    │
   └─────────┘          │   └─────────────┘            └────────┬─────────┘    │
                        │                       Service postgres│              │
                        │                              ┌────────▼─────────┐    │
                        │                              │ StatefulSet + PVC│    │
                        │                              └──────────────────┘    │
                        └──────────────────────────────────────────────────────┘
```

| Objet | Rôle | Dans ShopFlow |
|---|---|---|
| **Node** | Une machine (ici un conteneur kind) | 1 control-plane + 2 workers |
| **Namespace** | Espace isolé dans le cluster | `shopflow`, `traefik`, `kube-system` |
| **Pod** | Plus petite unité : un ou plusieurs conteneurs qui partagent réseau et disque. Éphémère | Chaque instance de l'API |
| **Deployment** | Maintient N pods identiques, gère les mises à jour progressives (*rolling update*) | `shopflow-api`, `shopflow-web` |
| **ReplicaSet** | Créé par le Deployment, il garantit le nombre de pods | (automatique) |
| **StatefulSet** | Comme un Deployment, mais avec identité stable (`postgres-0`) et un disque par pod | PostgreSQL |
| **PersistentVolumeClaim** | Demande de stockage persistant | Données PostgreSQL |
| **Service** | Adresse IP/DNS **stable** devant des pods qui changent, avec répartition de charge | `shopflow-api`, `postgres` |
| **Ingress** | Règles de routage HTTP depuis l'extérieur | `/api` → API, `/` → web |
| **ConfigMap** | Configuration non sensible | URL de la base, email admin |
| **Secret** | Données sensibles (encodées en Base64, **pas chiffrées** par défaut) | Mots de passe, secret JWT |
| **Probes** | Sondes de santé : *startup*, *liveness* (redémarrer ?), *readiness* (envoyer du trafic ?) | `/actuator/health/*` |
| **HPA** | Ajoute/retire des pods selon le CPU | API : 1 à 3 pods en local |
| **PodDisruptionBudget** | Garde un minimum de pods pendant une maintenance | `minAvailable: 1` |
| **NetworkPolicy** | Pare-feu entre pods | Seule l'API peut joindre PostgreSQL |

**Principe fondamental : le modèle déclaratif.** On ne dit pas « lance 2 pods », on déclare
« je veux 2 pods ». Kubernetes compare en permanence l'**état désiré** et l'**état réel**, et
corrige les écarts. C'est la *boucle de réconciliation*.

---

## 3. Étape 1 — Installer kubectl, kind et Helm

> Au chapitre 08, Ansible fera ces installations automatiquement. Ici on les fait à la main pour
> comprendre. (Sur Mac : `brew install kubectl kind helm`.)

```bash
curl -LO "https://dl.k8s.io/release/v1.34.2/bin/linux/amd64/kubectl"
```
Télécharge le binaire `kubectl` (`-L` suit les redirections, `-O` garde le nom du fichier).

```bash
sudo install -m 0755 kubectl /usr/local/bin/kubectl && rm kubectl
```
`install` copie le fichier dans un dossier du `PATH` avec les droits d'exécution (`0755`).

```bash
curl -Lo kind https://kind.sigs.k8s.io/dl/v0.30.0/kind-linux-amd64 && sudo install -m 0755 kind /usr/local/bin/kind && rm kind
```

```bash
curl -fsSL https://get.helm.sh/helm-v3.19.2-linux-amd64.tar.gz | tar -xz linux-amd64/helm && sudo install -m 0755 linux-amd64/helm /usr/local/bin/helm && rm -r linux-amd64
```
Télécharge l'archive et l'extrait à la volée (`tar -x` extraire, `-z` gzip).

```bash
kubectl version --client && kind version && helm version
```

---

## 4. Étape 2 — Créer le cluster

Arrêtez d'abord Docker Compose pour libérer la RAM : `docker compose down`.

La configuration [`infra/kind/kind-config.yaml`](../infra/kind/kind-config.yaml) :

```yaml
nodes:
  - role: control-plane
    labels:
      ingress-ready: "true"
    extraPortMappings:
      - containerPort: 30080    # port du nœud où écoutera Traefik
        hostPort: 8081          # http://localhost:8081 sur votre PC
  - role: worker
  - role: worker
```

```bash
kind create cluster --config infra/kind/kind-config.yaml
```
Crée 3 conteneurs Docker (les nœuds), installe Kubernetes dedans, et ajoute un **contexte**
`kind-shopflow` dans `~/.kube/config` (le fichier qui dit à `kubectl` à quel cluster parler).

```bash
kubectl get nodes
```
Liste les nœuds : 3 nœuds `Ready`.

```bash
kubectl get pods -A
```
Liste les pods de **tous** les namespaces (`-A`) : vous voyez les composants internes (etcd,
apiserver, coredns...). Kubernetes se fait tourner lui-même dans des pods.

```bash
docker ps
```
Les 3 nœuds sont bien des conteneurs Docker.

---

## 5. Étape 3 — Installer les add-ons : Traefik et metrics-server

```bash
helm repo add traefik https://traefik.github.io/charts
```
Ajoute le dépôt de charts de Traefik (comme ajouter une source `apt`).

```bash
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
```
```bash
helm repo update
```
Télécharge l'index à jour des charts disponibles.

```bash
helm install traefik traefik/traefik --version 43.0.0 --namespace traefik --create-namespace -f infra/kind/traefik-values.yaml --wait
```
| Élément | Signification |
|---|---|
| `install traefik` | Nom de la *release* (l'installation) |
| `traefik/traefik` | Le chart : `dépôt/nom` |
| `--version 43.0.0` | Version **figée** du chart : sans elle, une nouvelle version peut casser l'installation (le chart 43 a changé le format de `service`) |
| `--namespace traefik --create-namespace` | Installé dans son propre namespace, créé si besoin |
| `-f traefik-values.yaml` | Nos paramètres : Service `NodePort` 30080, placé sur le control-plane, classe d'Ingress par défaut |
| `--wait` | Attend que les pods soient prêts |

```bash
helm install metrics-server metrics-server/metrics-server --namespace kube-system --set "args={--kubelet-insecure-tls}"
```
`--set` surcharge une valeur sans fichier. L'option `--kubelet-insecure-tls` est nécessaire, car
les certificats des nœuds kind sont auto-signés (**uniquement en local**).

```bash
kubectl top nodes
```
Après environ une minute, affiche le CPU et la RAM consommés : metrics-server fonctionne.

---

## 6. Étape 4 — Préparer le namespace et les images

```bash
kubectl create namespace shopflow
```
```bash
kubectl label namespace shopflow pod-security.kubernetes.io/enforce=restricted
```
Active les **Pod Security Standards** au niveau `restricted` : Kubernetes **refuse** tout pod de
ce namespace qui tournerait en root, avec des privilèges ou sans profil seccomp. Nos 3 composants
y sont conformes (voir les `securityContext` du chart).

```bash
docker build -t shopflow-api:local ./backend && docker build -t shopflow-web:local ./frontend
```
```bash
kind load docker-image shopflow-api:local shopflow-web:local --name shopflow
```
Copie les images locales **dans les nœuds** du cluster. Pas besoin de registre : c'est la
méthode idéale en local (en CI, on utilise GHCR).

---

## 7. Étape 5 — Le chart Helm de ShopFlow

```
infra/helm/shopflow/
├── Chart.yaml            # nom, version du chart, version de l'application
├── values.yaml           # TOUS les paramètres et leurs valeurs par défaut
├── values-local.yaml     # surcharges pour kind (moins de réplicas)
└── templates/
    ├── _helpers.tpl      # fonctions réutilisables (labels, URL de la base)
    ├── secret.yaml       # Secret (valeurs obligatoires, sans défaut)
    ├── configmap.yaml    # configuration non sensible
    ├── postgres.yaml     # Service headless + StatefulSet
    ├── api.yaml          # Deployment + Service + HPA + PDB
    ├── web.yaml          # Deployment + Service
    ├── ingress.yaml      # routage /api et /
    ├── networkpolicy.yaml
    └── NOTES.txt         # message affiché après l'installation
```

**Le templating :** les fichiers de `templates/` sont des manifestes Kubernetes avec des
variables `{{ ... }}` (syntaxe Go template) remplies depuis `values.yaml` :

```yaml
image: "{{ .Values.api.image.repository }}:{{ .Values.api.image.tag }}"
```

**Les choix importants, expliqués :**

| Extrait | Pourquoi |
|---|---|
| `{{ required "..." .Values.secrets.dbPassword }}` | Aucun secret par défaut : l'installation **échoue** si on oublie de le fournir |
| `checksum/config: {{ include ".../configmap.yaml" . \| sha256sum }}` | Si la config change, le hash change, donc les pods redémarrent automatiquement pour la relire |
| `strategy: RollingUpdate`, `maxSurge: 1`, `maxUnavailable: 0` | Mise à jour sans coupure : un nouveau pod est créé et doit être **prêt** avant qu'un ancien soit supprimé |
| `startupProbe` (jusqu'à 150 s) | Spring met quelques secondes à démarrer : on ne le tue pas pendant ce temps |
| `livenessProbe` → `/actuator/health/liveness` | Si l'application est bloquée, Kubernetes **redémarre** le conteneur |
| `readinessProbe` → `/actuator/health/readiness` | Si elle n'est pas prête, elle est **retirée du Service** (plus de trafic), sans redémarrage |
| `resources.requests` | Ce que le pod réserve : sert au placement sur un nœud et au calcul du HPA |
| `resources.limits.memory` sans limite CPU | La mémoire est plafonnée (OOMKilled au-delà) ; pas de limite CPU pour éviter le *throttling* de la JVM |
| `preStop: sleep 5` | À l'arrêt, laisse le temps à Traefik de retirer le pod avant de couper |
| `runAsNonRoot`, `readOnlyRootFilesystem`, `drop: ["ALL"]` | Durcissement : pas de root, système de fichiers en lecture seule (sauf `/tmp`), aucune capacité Linux |
| `topologySpreadConstraints` | Répartit les pods de l'API sur des nœuds différents (si un nœud tombe, l'API reste disponible) |
| Service `postgres` avec `clusterIP: None` | Service *headless* : DNS stable `postgres-0.postgres` pour le StatefulSet |
| `volumeClaimTemplates` | Chaque pod PostgreSQL obtient **son** volume persistant, qui survit à la suppression du pod |
| `NetworkPolicy` | Seuls les pods `shopflow-api` peuvent ouvrir le port 5432 de PostgreSQL |

**Vérifier le chart avant de l'installer :**

```bash
helm lint infra/helm/shopflow --set secrets.dbPassword=x,secrets.jwtSecret=y,secrets.adminPassword=z
```
Détecte les erreurs de syntaxe et de structure.

```bash
helm template shopflow infra/helm/shopflow -f infra/helm/shopflow/values-local.yaml --set secrets.dbPassword=x,secrets.jwtSecret=y,secrets.adminPassword=z | less
```
Affiche les manifestes **générés**, sans rien installer. Indispensable pour déboguer (`q` pour quitter `less`).

---

## 8. Étape 6 — Déployer ShopFlow

```bash
helm upgrade --install shopflow infra/helm/shopflow \
  --namespace shopflow \
  -f infra/helm/shopflow/values-local.yaml \
  --set secrets.dbPassword="$(openssl rand -hex 16)" \
  --set secrets.jwtSecret="$(openssl rand -base64 48)" \
  --set secrets.adminPassword='Admin123!' \
  --wait --timeout 10m
```
| Élément | Signification |
|---|---|
| `upgrade --install` | Installe si la release n'existe pas, sinon la met à jour : **idempotent** |
| `--namespace shopflow` | Namespace cible |
| `-f values-local.yaml` | Surcharges locales (s'ajoutent à `values.yaml`) |
| `--set secrets...` | Secrets générés à la volée, jamais écrits dans un fichier versionné |
| `--wait --timeout 10m` | Attend que tous les pods soient *Ready* |
| `\` | Continue la commande sur la ligne suivante |

> ⚠️ Une fois la base initialisée, le mot de passe PostgreSQL est **figé dans le volume**. Pour
> les mises à jour suivantes, réutilisez la même valeur : `helm upgrade ... --reuse-values`.

**Observer le déploiement :**

```bash
kubectl get pods -n shopflow -w
```
`-w` (*watch*) affiche les changements en direct : `postgres-0` démarre, puis l'API
(`Running` puis `1/1 READY`), puis le web. `Ctrl+C` pour quitter.

Ouvrez **http://localhost:8081** : ShopFlow tourne dans Kubernetes. 🎉

---

## 9. Étape 7 — kubectl au quotidien

| Commande | Ce qu'elle fait |
|---|---|
| `kubectl get all -n shopflow` | Vue d'ensemble : pods, services, deployments, replicasets, statefulsets, HPA |
| `kubectl get pods -n shopflow -o wide` | Pods avec leur nœud et leur IP |
| `kubectl describe pod <nom> -n shopflow` | Détails et **événements** (image introuvable, sonde en échec, OOMKilled...). **La commande n°1 de diagnostic** |
| `kubectl logs deploy/shopflow-api -n shopflow -f` | Logs de l'API en direct |
| `kubectl logs <pod> -n shopflow --previous` | Logs du conteneur **précédent** (après un crash) |
| `kubectl exec -it postgres-0 -n shopflow -- psql -U shopflow` | Ouvre une console SQL dans le pod (`-it` = interactif) |
| `kubectl port-forward svc/shopflow-api 9090:80 -n shopflow` | Tunnel vers le Service : Swagger sur http://localhost:9090/swagger-ui.html |
| `kubectl get events -n shopflow --sort-by=.lastTimestamp` | Derniers événements du namespace |
| `kubectl top pods -n shopflow` | CPU et RAM des pods |
| `kubectl config get-contexts` | Clusters connus de kubectl (`*` = contexte actif) |
| `helm list -n shopflow` | Releases installées |
| `helm history shopflow -n shopflow` | Historique des révisions |

Astuce : `alias k=kubectl` dans votre `~/.bashrc`.

---

## 10. Étape 8 — Expériences pour comprendre Kubernetes

**1) Auto-réparation (self-healing)**
```bash
kubectl delete pod -n shopflow -l app.kubernetes.io/name=shopflow-api
```
Supprime les pods de l'API (`-l` filtre par label). Faites `kubectl get pods -n shopflow -w` :
le Deployment en recrée immédiatement, car l'état désiré n'est plus respecté.

**2) Persistance** : passez une commande dans l'application, puis supprimez le pod de la base :
```bash
kubectl delete pod postgres-0 -n shopflow
```
Le StatefulSet recrée `postgres-0`, rattaché au **même volume** : la commande est toujours là.

**3) Mise à jour sans coupure (rolling update)** : modifiez un texte du front, reconstruisez,
rechargez l'image dans kind (étape 4), puis :
```bash
kubectl rollout restart deployment/shopflow-web -n shopflow
```
```bash
kubectl rollout status deployment/shopflow-web -n shopflow
```
Les pods sont remplacés un par un.

**4) Retour arrière (rollback)**
```bash
helm rollback shopflow 1 -n shopflow
```
Revient à la révision 1 du chart (`helm history` pour voir les numéros).

**5) Autoscaling (HPA)** — générez de la charge depuis un pod jetable :
```bash
kubectl run charge --image=busybox:1.37 --restart=Never -- /bin/sh -c "while true; do wget -q -O /dev/null http://shopflow-api.shopflow/api/products; done"
```
Ce pod tourne dans le namespace `default` et appelle le Service via son DNS interne
`<service>.<namespace>`.

```bash
kubectl get hpa -n shopflow -w
```
Le CPU monte au-dessus de 70 % de la *request* et le nombre de réplicas passe de 1 à 3.

```bash
kubectl delete pod charge
```
Arrête la charge. Après environ 5 minutes, le HPA redescend à 1 réplica.

---

## 11. Nettoyage avant le chapitre suivant

Au chapitre 07, Terraform va recréer **le même cluster** automatiquement. Supprimez celui-ci :

```bash
kind delete cluster --name shopflow
```
Supprime les conteneurs-nœuds et le contexte kubectl. Tout disparaît (c'est l'intérêt de kind).

---

## 12. Bonnes pratiques récapitulées

- Des sondes startup, liveness et readiness distinctes ; **jamais** tester la base dans la *liveness*
  (une panne de base redémarrerait tous les pods en boucle).
- *Requests* sur tout ; *limit* mémoire ; un PDB et une répartition sur plusieurs nœuds pour la haute disponibilité.
- Pods non-root, Pod Security Standards `restricted`, NetworkPolicies.
- Secrets obligatoires et hors Git ; en production : External Secrets Operator, Sealed Secrets ou Vault.
- Un chart Helm unique, des fichiers `values-<env>.yaml` par environnement, `helm lint` et `template` dans la CI.
- Labels standards `app.kubernetes.io/*`.

## 🏋️ Exercices

1. Passez l'API à 3 réplicas fixes (`--set api.hpa.enabled=false --set api.replicas=3`) et
   vérifiez avec `-o wide` qu'ils sont répartis sur les workers.
2. Ajoutez au chart une NetworkPolicy « *deny all* » par défaut, puis autorisez explicitement
   Traefik → web/API et API → PostgreSQL.
3. Cassez volontairement la *readinessProbe* (mauvais chemin) avec `helm upgrade` et observez :
   pod `Running` mais `0/1 READY`, et le déploiement bloqué sans coupure de service.
4. Ajoutez un `CronJob` qui fait un `pg_dump` quotidien de la base dans un volume.

## ✅ Checklist

- [ ] ShopFlow répond sur http://localhost:8081 depuis le cluster kind
- [ ] Je sais diagnostiquer un pod avec `describe`, `logs` et `events`
- [ ] J'ai réalisé les 5 expériences (self-healing, persistance, rolling update, rollback, HPA)
- [ ] Je sais expliquer : Pod, Deployment, Service, Ingress, StatefulSet, probes, HPA, Helm values et templates

➡️ Chapitre suivant : [07 — Terraform](07-terraform.md)
