variable "cluster_name" {
  description = "Nom du cluster kind"
  type        = string
  default     = "shopflow"
}

variable "kubernetes_version" {
  description = "Image du nœud kind (= version de Kubernetes)"
  type        = string
  default     = "kindest/node:v1.34.0"
}

variable "worker_count" {
  description = "Nombre de nœuds workers (en plus du control-plane)"
  type        = number
  default     = 2

  validation {
    condition     = var.worker_count >= 0 && var.worker_count <= 3
    error_message = "worker_count doit être compris entre 0 et 3 (limite de RAM d'un PC)."
  }
}

variable "http_port" {
  description = "Port de votre machine qui mène à l'Ingress du cluster (8080 est déjà pris par Docker Compose)"
  type        = number
  default     = 8081
}

variable "app_namespace" {
  description = "Namespace Kubernetes de l'application"
  type        = string
  default     = "shopflow"
}
