# Versions de Terraform et des "providers" (plugins qui savent parler à une API).
terraform {
  required_version = ">= 1.6"

  required_providers {
    # Crée des clusters Kubernetes "kind" (Kubernetes IN Docker) en local : 0 €
    kind = {
      source  = "tehcyx/kind"
      version = "~> 0.13"
    }
    # Installe des charts Helm dans le cluster
    helm = {
      source  = "hashicorp/helm"
      version = "~> 3.0"
    }
    # Crée des objets Kubernetes (namespaces...)
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 3.0"
    }
  }

  # État stocké localement (terraform.tfstate). En équipe, on utiliserait un
  # backend distant (S3, GitLab, Terraform Cloud) avec verrouillage.
  backend "local" {
    path = "terraform.tfstate"
  }
}
