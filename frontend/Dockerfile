# syntax=docker/dockerfile:1
# ===== Étape 1 : compiler l'application Angular avec Node =====
FROM node:22-alpine AS build
WORKDIR /app
# On copie d'abord les manifestes : la couche "npm ci" reste en cache tant qu'ils ne changent pas
COPY package.json package-lock.json ./
# Cache BuildKit du dossier de téléchargement npm, partagé entre builds (comme ~/.m2 côté backend)
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npx ng build --configuration production

# ===== Étape 2 : servir les fichiers statiques avec Nginx (sans Node !) =====
# Image "unprivileged" : Nginx tourne avec un utilisateur non-root sur le port 8080
FROM nginxinc/nginx-unprivileged:1.29-alpine
# Applique les correctifs de sécurité Alpine publiés après l'image de base
# (ex. brotli-libs CVE-2026-111497 signalée par Trivy), puis revient à l'utilisateur non-root
USER root
RUN apk upgrade --no-cache
USER 101
# Les fichiers *.template sont passés à envsubst au démarrage (remplace ${API_UPSTREAM})
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
ENV API_UPSTREAM=http://backend:8080
EXPOSE 8080
