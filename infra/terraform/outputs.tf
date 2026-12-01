output "cluster_name" {
  value = kind_cluster.this.name
}

output "kube_context" {
  description = "Contexte kubectl à utiliser"
  value       = "kind-${kind_cluster.this.name}"
}

output "app_url" {
  value = "http://localhost:${var.http_port}"
}

output "namespace" {
  value = kubernetes_namespace_v1.app.metadata[0].name
}
