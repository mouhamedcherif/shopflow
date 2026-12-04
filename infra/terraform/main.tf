# =============================================================================
# 1) Le cluster Kubernetes local (remplace AWS EKS)
# =============================================================================
resource "kind_cluster" "this" {
  name            = var.cluster_name
  node_image      = var.kubernetes_version
  wait_for_ready  = true
  kubeconfig_path = pathexpand("~/.kube/config")

  kind_config {
    kind        = "Cluster"
    api_version = "kind.x-k8s.io/v1alpha4"

    node {
      role = "control-plane"

      # Le port 30080 du nœud (NodePort de Traefik) est publié sur localhost:8081 (var.http_port)
      extra_port_mappings {
        container_port = 30080
        host_port      = var.http_port
        protocol       = "TCP"
      }
    }

    dynamic "node" {
      for_each = range(var.worker_count)
      content {
        role = "worker"
      }
    }
  }
}

# =============================================================================
# 2) Contrôleur Ingress Traefik (remplace AWS ALB)
#    NB : le projet ingress-nginx a été retiré en mars 2026, on utilise Traefik.
# =============================================================================
resource "helm_release" "traefik" {
  name             = "traefik"
  repository       = "https://traefik.github.io/charts"
  chart            = "traefik"
  version          = "43.0.0" # version figée : reproductible
  namespace        = "traefik"
  create_namespace = true
  wait             = true

  values = [yamlencode({
    service = { spec = { type = "NodePort" } } # chart >= 43 : type sous service.spec
    ports = {
      web       = { nodePort = 30080 }
      websecure = { expose = { default = false } }
    }
    # Traefik doit tourner sur le control-plane, seul nœud dont le port est publié
    nodeSelector = { "ingress-ready" = "true" }
    tolerations = [{
      key      = "node-role.kubernetes.io/control-plane"
      operator = "Exists"
      effect   = "NoSchedule"
    }]
    ingressClass = { enabled = true, isDefaultClass = true }
  })]

  depends_on = [kubernetes_labels.control_plane_ingress_ready]
}

# Étiquette le nœud control-plane pour que Traefik y soit planifié
resource "kubernetes_labels" "control_plane_ingress_ready" {
  api_version = "v1"
  kind        = "Node"
  metadata {
    name = "${var.cluster_name}-control-plane"
  }
  labels = {
    "ingress-ready" = "true"
  }

  depends_on = [kind_cluster.this]
}

# =============================================================================
# 3) metrics-server : fournit la consommation CPU/RAM (nécessaire au HPA)
# =============================================================================
resource "helm_release" "metrics_server" {
  name       = "metrics-server"
  repository = "https://kubernetes-sigs.github.io/metrics-server/"
  chart      = "metrics-server"
  namespace  = "kube-system"

  # Les certificats des kubelets kind sont auto-signés
  set = [{
    name  = "args[0]"
    value = "--kubelet-insecure-tls"
  }]

  depends_on = [kind_cluster.this]
}

# =============================================================================
# 4) Namespace de l'application
# =============================================================================
resource "kubernetes_namespace_v1" "app" {
  metadata {
    name = var.app_namespace
    labels = {
      # Pod Security Standards : refuse les pods non sécurisés (root, privilégiés...)
      "pod-security.kubernetes.io/enforce" = "restricted"
    }
  }

  depends_on = [kind_cluster.this]
}
