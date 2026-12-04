# syntax=docker/dockerfile:1
# ===== Étape 1 : compiler l'application Angular avec Node =====
FROM node:26-alpine AS build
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
# Les fichiers *.template sont passés à envsubst au démarrage (remplace ${API_UPSTREAM})
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
ENV API_UPSTREAM=http://backend:8080
EXPOSE 8080
