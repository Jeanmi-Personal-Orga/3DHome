# Mon Plan 3D : interface compilée + serveur local, dans un seul conteneur.

# 1. Compilation
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. Exécution : seulement les dépendances de production et les fichiers compilés
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    # Dans le conteneur, il faut écouter sur toutes ses interfaces pour que Docker transmette les requêtes.
    # Le port n'est publié que sur 127.0.0.1 de l'ordinateur (docker-compose.yml) : rien n'est joignable
    # depuis le réseau, et le serveur refuse toujours les en-têtes Host et Origin qui ne sont pas locaux.
    HOST=0.0.0.0 \
    PORT=8080 \
    DATA_DIR=/app/data \
    STATIC_DIR=/app/dist
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null --header "Host: 127.0.0.1" http://127.0.0.1:8080/api/projects || exit 1
CMD ["node", "dist-server/main.js"]
