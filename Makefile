# Raccourcis : "make <cible>". Chaque cible lance les commandes expliquées dans docs/.
.PHONY: help test compose-up compose-down infra deploy status destroy

help:          ## Affiche cette aide
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

test:          ## Lance tous les tests (backend + frontend)
	cd backend && ./mvnw -B verify
	cd frontend && npm ci && npx ng test --watch=false

compose-up:    ## Démarre la stack Docker Compose (http://localhost:4200)
	docker compose up -d --build

compose-down:  ## Arrête la stack Docker Compose
	docker compose down

infra:         ## Crée le cluster kind + Traefik + metrics-server (Terraform)
	cd infra/terraform && terraform init && terraform apply

deploy:        ## Construit et déploie l'application sur kind (Ansible + Helm)
	cd infra/ansible && ansible-playbook playbooks/deploy.yml

status:        ## Affiche l'état des pods
	kubectl -n shopflow get pods,svc,ingress,hpa

destroy:       ## Supprime le cluster kind (libère la RAM)
	cd infra/terraform && terraform destroy
