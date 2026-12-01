# 10 — Questions d'entretien par technologie (avec réponses)

Conseil : pour chaque réponse, citez un **exemple concret de ShopFlow** (« dans mon projet,
j'ai utilisé `@Version` sur le stock parce que... »). Un recruteur retient bien plus un exemple vécu
qu'une définition.

---

## 1. Java 21 — style certification OCP (1Z0-830)

**Q1. Ce code compile-t-il ?**
```java
record Point(int x, int y) {
    Point {
        if (x < 0) throw new IllegalArgumentException();
        this.x = x;
    }
}
```
**Non.** Dans un *constructeur compact*, on ne peut pas affecter les champs (`this.x = ...`) :
ils sont affectés automatiquement à la fin. On peut en revanche réaffecter le **paramètre** (`x = Math.abs(x);`).

**Q2. Un record peut-il hériter d'une classe ? Avoir un champ d'instance supplémentaire ?**
Non dans les deux cas : un record étend implicitement `java.lang.Record`, il est `final`, et
seuls ses composants sont des champs d'instance. Il peut implémenter des interfaces, et avoir
des champs et méthodes `static` ainsi que des méthodes d'instance.

**Q3. Que se passe-t-il ?**
```java
Object o = 42;
String s = switch (o) {
    case Integer i -> "int";
    case Integer i when i > 10 -> "grand int";
    default -> "autre";
};
```
**Erreur de compilation** : le 2ᵉ `case` est **dominé** par le 1ᵉʳ (il ne peut jamais être
atteint). Il faut mettre le cas le plus spécifique (avec `when`) en premier.

**Q4. Pourquoi ce `switch` n'a-t-il pas besoin de `default` ?**
```java
sealed interface Shape permits Circle, Square {}
record Circle(double r) implements Shape {}
record Square(double c) implements Shape {}
double area(Shape s) {
    return switch (s) {
        case Circle c -> Math.PI * c.r() * c.r();
        case Square q -> q.c() * q.c();
    };
}
```
Parce que l'interface est **sealed** : le compilateur connaît tous les sous-types et vérifie
l'**exhaustivité**. Si on ajoute `Triangle`, ce code ne compile plus, ce qui est une sécurité.
(C'est le principe de `OrderStatus.allowedNext()` dans ShopFlow.)

**Q5. Que vaut `switch` sur `null` ?** Sans `case null`, il lève une `NullPointerException`.
Depuis Java 21, on peut écrire `case null ->` ou `case null, default ->`.

**Q6. Record patterns :** que fait `if (obj instanceof Point(int x, int y) && x > 0)` ?
Il teste le type **et** déconstruit le record. `x` et `y` ne sont utilisables que là où le test
est vrai (*flow scoping*).

**Q7. Sous-classe d'une classe `sealed` : quelles contraintes ?** Elle doit être `final`,
`sealed` ou `non-sealed`, et se trouver dans le même module (ou le même package si on n'utilise pas de modules).

**Q8. Résultat ?**
```java
List<Integer> l = List.of(1, 2, 3);
l.add(4);
```
`UnsupportedOperationException` à l'exécution : `List.of` est immuable (et refuse aussi `null`,
avec une NPE). `Arrays.asList` permet `set` mais pas `add`.

**Q9. Sequenced Collections (Java 21) :** que renvoie `List.of(1,2,3).reversed()` ? `HashSet`
est-il une `SequencedCollection` ?
Une **vue** inversée. `HashSet` n'a pas d'ordre : ce n'en est pas une. En revanche `LinkedHashSet`
(`SequencedSet`), `TreeSet`, `ArrayList`, `Deque` et `LinkedHashMap` (`SequencedMap`) le sont,
avec `getFirst()`, `getLast()`, `addFirst()`, `reversed()`.

**Q10. Virtual threads : faut-il les mettre dans un pool ?**
Non. Ils sont très légers, on en crée **un par tâche** (`Executors.newVirtualThreadPerTaskExecutor()`).
Pour limiter la concurrence (ex. 10 appels simultanés à une API externe), on utilise un `Semaphore`.
Dans ShopFlow, `spring.threads.virtual.enabled=true` fait traiter chaque requête HTTP par un virtual thread.

**Q11. Qu'est-ce que le *pinning* ?** En Java 21, un virtual thread qui bloque **dans un bloc
`synchronized`** reste attaché à son thread porteur, ce qui supprime l'intérêt des virtual threads.
On préfère `ReentrantLock`. (Le problème est corrigé en Java 24, JEP 491.)

**Q12. Que s'affiche-t-il ?**
```java
long n = Stream.of(1, 2, 3).peek(System.out::println).count();
```
Potentiellement **rien** : depuis Java 9, `count()` peut court-circuiter le pipeline quand la
taille est connue d'avance. Ne jamais mettre de logique dans `peek`.

**Q13.** `Integer a = 127, b = 127; a == b` vaut `true`, mais avec `128`, `false`. Pourquoi ?
Le cache de l'autoboxing couvre -128 à 127. `==` compare des **références** : on compare des
objets avec `equals`.

**Q14. `var` :** `var x = null;` compile-t-il ? **Non** (type impossible à inférer). `var` est
réservé aux variables **locales** (interdit pour les champs, paramètres de méthode et types de retour).

**Q15. Text blocks :** les espaces en fin de ligne d'un `"""` sont supprimés ; l'indentation
commune est retirée ; `\` en fin de ligne supprime le saut de ligne.

**Q16. `BigDecimal` :** pourquoi `new BigDecimal("0.1")` et pas `new BigDecimal(0.1)` ?
Le `double` 0.1 n'est pas représentable exactement : on obtiendrait `0.1000000000000000055...`.
On utilise la chaîne ou `BigDecimal.valueOf(0.1)`, et `compareTo` plutôt qu'`equals`
(`2.0` n'est pas `equals` à `2.00`).

---

## 2. Spring Boot

**Q. Comment fonctionne l'auto-configuration ?**
Spring Boot lit les classes listées dans `META-INF/spring/...AutoConfiguration.imports` ; chacune
s'active selon des conditions (`@ConditionalOnClass`, `@ConditionalOnMissingBean`, `@ConditionalOnProperty`).
Exemple : le driver PostgreSQL et une URL sont présents, donc une `DataSource` est créée. Et si vous
déclarez votre propre bean, celui de Boot s'efface.

**Q. `@Component` ou `@Bean` ?** `@Component` (et `@Service`, `@Repository`, `@RestController`)
annote **vos** classes, détectées par le scan. `@Bean` dans une `@Configuration` sert à créer un
objet d'une librairie tierce (dans ShopFlow : `JwtDecoder`, `PasswordEncoder`).

**Q. Pourquoi l'injection par constructeur ?** Les dépendances sont explicites et `final`,
l'objet est toujours complet, il n'y a pas besoin de Spring pour les tests unitaires, et les
dépendances circulaires sont détectées au démarrage.

**Q. Pourquoi `@Transactional` ne marche pas sur `this.autreMethode()` ?** Spring applique la
transaction via un **proxy**. Un appel interne contourne le proxy. Solution : mettre la méthode
dans un autre bean.

**Q. Sur quelles exceptions `@Transactional` fait-il un rollback ?** Par défaut, sur les
`RuntimeException` et `Error`, pas sur les exceptions *checked* (sauf `rollbackFor`).

**Q. Propagation `REQUIRED` ou `REQUIRES_NEW` ?** `REQUIRED` (défaut) rejoint la transaction
existante. `REQUIRES_NEW` suspend la transaction en cours et en ouvre une nouvelle. Exemple : un
journal d'audit qui doit être enregistré même si l'opération principale échoue.

**Q. Quel est l'intérêt d'Actuator en production ?** `/health/liveness` et `/health/readiness`
pour les sondes Kubernetes, `/prometheus` pour les métriques, `/info` pour la version.
N'exposer que le nécessaire (`management.endpoints.web.exposure.include`).

**Q. Comment gérez-vous la configuration par environnement ?** Avec les variables
d'environnement (`${DB_URL:...}`) et les profils Spring (`application-prod.yml`). Les secrets
n'apparaissent jamais dans les fichiers : ils sont injectés par Docker, Kubernetes ou un gestionnaire de secrets.

**Q. Qu'est-ce que ProblemDetail ?** Le format d'erreur standard RFC 7807 (`type`, `title`,
`status`, `detail`), natif dans Spring 6. Centralisé avec `@RestControllerAdvice`.

---

## 3. JPA / Hibernate

**Q. Qu'est-ce que le problème N+1, et comment le résoudre ?** 1 requête pour N entités, puis
N requêtes pour charger une relation. Solutions : `JOIN FETCH` en JPQL, `@EntityGraph` (utilisé
dans `ProductRepository`), `@BatchSize` ou `default_batch_fetch_size`, ou une projection DTO.

**Q. Qu'est-ce que `LazyInitializationException` ?** On accède à une relation LAZY **après** la
fermeture de la transaction. Bonne solution : charger ce qu'il faut dans le service (fetch join,
EntityGraph) et renvoyer un DTO. Mauvaises solutions : passer en EAGER ou activer `open-in-view`.

**Q. EAGER ou LAZY par défaut ?** `@ManyToOne` et `@OneToOne` sont EAGER, `@OneToMany` et
`@ManyToMany` sont LAZY. Bonne pratique : **tout en LAZY**.

**Q. Verrou optimiste ou pessimiste ?** L'optimiste (`@Version`) ne verrouille rien et vérifie
la version à l'UPDATE : idéal quand les conflits sont rares (le stock dans ShopFlow). Le
pessimiste (`@Lock(PESSIMISTIC_WRITE)`, soit `SELECT ... FOR UPDATE`) bloque la ligne : adapté
aux conflits fréquents, mais limite la concurrence.

**Q. Qu'est-ce que le dirty checking ?** Une entité *managée* modifiée dans une transaction est
automatiquement sauvegardée au commit, sans `save()`.

**Q. Pourquoi `ddl-auto=validate` + Flyway plutôt que `update` ?** `update` ne gère ni les
renommages, ni les suppressions, ni les données. Il est imprévisible et non versionné. Flyway
fournit des migrations versionnées, relues en revue de code, identiques sur tous les environnements.

---

## 4. Spring Security & JWT

**Q. Comment fonctionne votre authentification ?** Le login vérifie le hash BCrypt, puis renvoie
un JWT HS256 (`sub`, `uid`, `roles`, `exp`). Chaque requête envoie `Authorization: Bearer`.
Le *resource server* vérifie la signature et l'expiration, puis convertit `roles` en `ROLE_*`.
Aucune session n'est stockée côté serveur.

**Q. Pourquoi désactiver CSRF ?** CSRF exploite les cookies envoyés automatiquement par le
navigateur. Notre token est envoyé **explicitement** dans un en-tête. (Si on mettait le JWT dans
un cookie, il faudrait réactiver CSRF ou utiliser `SameSite=Strict`.)

**Q. Quelles faiblesses du JWT connaissez-vous, et comment y remédier ?** Un JWT est difficile à
révoquer avant expiration. Remèdes : durée courte (15 à 60 min), *refresh token* révocable stocké
en base, liste de révocation. Le contenu est lisible : pas de données sensibles. Le secret doit
faire au moins 256 bits.

**Q. HS256 ou RS256 ?** HS256 utilise un secret partagé (signer et vérifier avec la même clé),
ce qui est simple pour une seule API. RS256 signe avec une clé **privée** et vérifie avec une clé
**publique** (publiée en JWKS) : c'est indispensable quand plusieurs services vérifient les tokens
d'un fournisseur d'identité (Keycloak, Cognito, Auth0).

**Q. Où stocker le token côté navigateur ?** En `localStorage`/`sessionStorage`, il est
vulnérable au XSS. En mémoire avec un *refresh token* en cookie `HttpOnly; Secure; SameSite`,
c'est plus sûr. Dans tous les cas : CSP et échappement systématique (fait par Angular).

**Q. 401 ou 403 ?** 401 : pas (ou mal) authentifié. 403 : authentifié mais pas autorisé.

---

## 5. Angular & RxJS

**Q. Signals ou Observables ?** Les signals portent un **état** synchrone, avec dépendances
suivies automatiquement (`computed`). Les Observables portent des **flux d'événements** dans le
temps (HTTP, saisie, WebSocket), avec des opérateurs puissants. On fait le pont avec `toSignal`
et `toObservable` (voir `product-list.ts`).

**Q. `switchMap`, `mergeMap`, `concatMap`, `exhaustMap` ?**
| Opérateur | Comportement | Cas d'usage |
|---|---|---|
| `switchMap` | Annule le précédent | Recherche à la frappe |
| `mergeMap` | Tout en parallèle | Téléchargements indépendants |
| `concatMap` | L'un après l'autre, dans l'ordre | Sauvegardes successives |
| `exhaustMap` | Ignore les nouveaux tant que l'actuel n'est pas fini | Bouton « Payer » (anti double-clic) |

**Q. `computed` ou `effect` ?** `computed` dérive une valeur (pure, mémoïsée). `effect` sert aux
effets de bord (localStorage, logs) ; on ne l'utilise pas pour propager de l'état.

**Q. Qu'apporte zoneless ?** Plus de `zone.js` qui intercepte tous les événements asynchrones :
Angular rafraîchit l'écran sur les changements de signals, les événements du template et le pipe
`async`. Le bundle est plus petit et l'application plus performante.

**Q. Standalone ou NgModule ?** Le standalone apporte moins de boilerplate, des dépendances
explicites par composant, un meilleur *tree-shaking* et un lazy loading direct (`loadComponent`).

**Q. Comment éviter les fuites mémoire ?** Avec `toSignal`, le pipe `async`, ou
`takeUntilDestroyed()` sur les `subscribe` manuels. Les requêtes `HttpClient` se terminent
d'elles-mêmes.

**Q. Les guards sécurisent-ils l'application ?** Non : ils servent l'ergonomie. La sécurité est
**toujours** côté API.

**Q. Comment évitez-vous les problèmes CORS ?** Avec des URL relatives `/api` : un proxy en dev
(`proxy.conf.json`), Nginx ou l'Ingress en production. Même origine, donc pas de CORS.

---

## 6. Docker

**Q. Image ou conteneur ?** Une image est un modèle immuable en couches ; un conteneur est une
instance en cours d'exécution, avec une couche inscriptible éphémère.

**Q. Qu'est-ce que le multi-stage build, et pourquoi ?** Une étape pour compiler (JDK, Maven,
Node) et une étape finale minimale (JRE, Nginx) qui ne copie que l'artefact. Résultat : une image
plus petite, plus rapide à déployer, avec une surface d'attaque réduite.

**Q. Comment optimiser le cache ?** Copier d'abord les manifestes de dépendances (`pom.xml`,
`package-lock.json`), installer les dépendances, **puis** copier le code. Ajouter un `.dockerignore`.

**Q. `CMD` ou `ENTRYPOINT` ? Forme exec ou forme shell ?** `ENTRYPOINT` est l'exécutable, `CMD`
les arguments par défaut. La forme exec (`["java", ...]`) fait de l'application le PID 1, qui reçoit
SIGTERM et peut donc s'arrêter proprement.

**Q. Pourquoi un utilisateur non-root avec un UID numérique ?** Pour limiter l'impact d'une
compromission. Kubernetes (`runAsNonRoot`) ne peut vérifier qu'un UID **numérique**.

**Q. `depends_on` suffit-il ?** Non, il ne fait qu'ordonner le démarrage. Il faut un
`healthcheck` + `condition: service_healthy`.

**Q. Volume ou bind mount ?** Un volume est géré par Docker et portable (données de base). Un
bind mount monte un dossier de l'hôte (code en dev).

---

## 7. Kubernetes & Helm

**Q. Liveness, readiness et startup probes ?** La liveness redémarre si l'application est bloquée.
La readiness retire du trafic si l'application n'est pas prête. La startup protège un démarrage
lent. **Piège** : ne pas tester la base dans la liveness, sinon une panne de base provoque des
redémarrages en cascade.

**Q. Deployment ou StatefulSet ?** Un StatefulSet apporte une identité stable (`postgres-0`), un
volume par pod et un ordre de démarrage garanti. C'est le choix pour les bases et les brokers.

**Q. Quels types de Service ?** ClusterIP (interne), NodePort (port sur chaque nœud, utilisé par
Traefik dans kind), LoadBalancer (load balancer cloud), headless (`clusterIP: None`, DNS par pod).

**Q. Ingress ou Service LoadBalancer ?** Un Ingress fournit **un** point d'entrée L7 avec
routage par chemin ou nom d'hôte, et TLS. Un LoadBalancer crée un load balancer (payant) par service.

**Q. Requests ou limits ? Que se passe-t-il en cas de dépassement ?** Les requests servent au
placement sur un nœud et au HPA. Les limits sont un plafond : au-delà, la mémoire provoque un
`OOMKilled` et le CPU du *throttling*. Les classes QoS (Guaranteed, Burstable, BestEffort)
déterminent l'ordre d'éviction.

**Q. Comment faire une mise à jour sans coupure ?** `RollingUpdate` avec `maxUnavailable: 0`,
une readiness correcte, un arrêt gracieux (`server.shutdown=graceful`), un `preStop`, et un PDB.

**Q. Un pod est en `CrashLoopBackOff` : votre démarche ?** `kubectl describe pod` (événements),
`kubectl logs --previous`, vérification de la config (ConfigMap/Secret), des probes et des ressources.

**Q. Les Secrets Kubernetes sont-ils sûrs ?** Ils sont seulement encodés en Base64. Il faut
activer le chiffrement d'etcd, appliquer un RBAC strict, et utiliser External Secrets, Sealed
Secrets ou Vault.

**Q. HPA, VPA, Cluster Autoscaler ?** Le HPA ajoute des pods. Le VPA ajuste les ressources d'un
pod. Le Cluster Autoscaler (ou Karpenter) ajoute des nœuds.

**Q. Helm : à quoi servent `values.yaml`, `--atomic` et l'annotation checksum ?** `values.yaml`
paramètre le chart par environnement. `--atomic` fait un rollback automatique en cas d'échec.
L'annotation checksum redémarre les pods quand la ConfigMap ou le Secret change.

---

## 8. Terraform

**Q. À quoi sert le state ? Pourquoi un state distant et verrouillé ?** Il fait la correspondance
entre le code et les ressources réelles. Un state distant permet le travail d'équipe, et le verrou
empêche deux `apply` simultanés. Il contient des secrets : il doit être chiffré et son accès restreint.

**Q. `count` ou `for_each` ?** `for_each` indexe par clé stable. Avec `count`, supprimer un
élément au milieu décale les index et **recrée** des ressources.

**Q. Que fait `terraform plan` en CI ?** Il montre l'impact exact d'une PR sur l'infrastructure
avant le merge ; les reviewers valident le plan.

**Q. Qu'est-ce qu'une dérive, et comment la gérer ?** Une modification manuelle hors Terraform.
`plan` la détecte ; on la corrige par `apply`, ou on l'intègre au code. Règle : aucune
modification manuelle.

**Q. `import`, `moved`, `removed` ?** `import` adopte une ressource existante. `moved` renomme
ou déplace dans le code sans détruire. `removed` retire du state sans détruire.

**Q. `lifecycle` ?** `prevent_destroy` (protéger une base), `create_before_destroy` (remplacer
sans coupure), `ignore_changes` (attributs gérés ailleurs).

**Q. Module ?** Un dossier réutilisable avec `variables` et `outputs`. Exemples : les modules
communautaires `terraform-aws-modules/vpc` ou `eks`.

---

## 9. Ansible

**Q. Qu'est-ce que l'idempotence ? Comment la garantir avec `command` ?** Relancer ne change
rien si l'état est déjà bon. `command` et `shell` ne sont pas idempotents par défaut : on ajoute
`creates:`, `changed_when:`, ou on préfère un module dédié.

**Q. Rôle : structure ?** `tasks/`, `handlers/`, `defaults/` (priorité la plus faible),
`vars/`, `templates/` (Jinja2), `files/`, `meta/`.

**Q. Qu'est-ce qu'un handler ?** Une tâche déclenchée par `notify` (ex. redémarrer Nginx après un
changement de config), exécutée **une seule fois** en fin de play, et seulement si quelque chose a changé.

**Q. Comment gérer les secrets ?** Avec Ansible Vault (`ansible-vault encrypt`), ou des lookups
vers un gestionnaire de secrets, et `no_log: true` sur les tâches sensibles.

**Q. Ansible ou Terraform ?** Voir le chapitre 08 : provisioning déclaratif avec state, ou
configuration procédurale sans state. Ils se complètent.

**Q. `--check --diff` ?** Mode simulation : affiche ce qui changerait, sans rien modifier.

---

## 10. CI/CD

**Q. Intégration continue, livraison continue, déploiement continu ?** La CI teste chaque
modification. La livraison continue produit un artefact toujours déployable, avec une mise en
production manuelle. Le déploiement continu met en production automatiquement.

**Q. Pourquoi « build once, deploy many » ?** L'artefact testé est **exactement** celui qui est
déployé partout ; seule la configuration change par environnement.

**Q. Comment sécuriser un pipeline ?** Permissions minimales, jetons éphémères (OIDC vers le
cloud, `GITHUB_TOKEN`), pas de secrets dans les logs, actions épinglées, scans (Trivy, CodeQL,
Dependabot), branches protégées.

**Q. Blue/green, canary ou rolling ?** Le rolling remplace progressivement (par défaut dans K8s).
Le blue/green bascule d'un coup entre deux environnements complets (rollback instantané, coût
doublé). Le canary envoie un petit pourcentage du trafic à la nouvelle version, puis augmente.

**Q. Comment gérez-vous un rollback avec une migration de base ?** Les migrations doivent être
**rétrocompatibles** (pattern *expand/contract* : ajouter la colonne, déployer, migrer les
données, puis supprimer l'ancienne colonne dans une version ultérieure). Le rollback applicatif
(`helm rollback`) reste alors sûr.

---

## 11. AWS (concepts, même sans compte)

| Question | Réponse courte |
|---|---|
| Security Group ou NACL ? | Le SG est *stateful*, au niveau de l'interface réseau, avec des règles d'autorisation uniquement. La NACL est *stateless*, au niveau du subnet, avec des règles allow et deny |
| Subnet public ou privé ? | Un subnet public a une route vers l'Internet Gateway. Un subnet privé sort via un NAT. Les pods et la base vont en privé |
| RDS Multi-AZ ou Read Replica ? | Multi-AZ = haute disponibilité (standby synchrone, failover automatique). Read Replica = montée en charge en lecture (asynchrone) |
| ALB ou NLB ? | L'ALB travaille en L7 (HTTP, routage par chemin, WAF). Le NLB travaille en L4 (TCP/UDP, IP fixe, très faible latence) |
| Comment un pod EKS accède-t-il à S3 sans clé ? | IRSA ou EKS Pod Identity : un rôle IAM est associé au ServiceAccount |
| Comment la CI s'authentifie-t-elle sur AWS ? | OIDC GitHub → `AssumeRoleWithWebIdentity` → identifiants temporaires. Aucune clé stockée |
| Qu'est-ce que le modèle de responsabilité partagée ? | AWS sécurise l'infrastructure du cloud ; le client sécurise ce qu'il y met (IAM, données, configuration, OS des EC2) |
| Comment maîtriser les coûts ? | Budgets et alertes, tags, arrêt et destruction des environnements hors usage, Spot pour les workloads tolérants, dimensionnement au plus juste |

---

## 12. Questions « projet » à préparer (on vous les posera)

1. *Présentez votre projet en 2 minutes.* (Architecture, stack, ce que **vous** avez fait, un défi résolu.)
2. *Quel a été le problème technique le plus difficile ?* (Ex. pods refusés par les Pod Security
   Standards à cause d'un utilisateur non numérique dans l'image : diagnostic avec `kubectl describe`,
   puis correction dans le Dockerfile.)
3. *Comment garantissez-vous qu'un déploiement ne casse pas la production ?* (Tests, CI, images
   immuables, probes, rolling update, `--atomic`, smoke test, rollback.)
4. *Comment avez-vous sécurisé l'application ?* (Voir la checklist sécurité du chapitre 09.)
5. *Que feriez-vous pour passer en production réelle ?* (Voir le tableau AWS du chapitre 09 :
   HTTPS, base managée, gestionnaire de secrets, monitoring et alertes, sauvegardes.)

Bonne préparation ! 🚀
