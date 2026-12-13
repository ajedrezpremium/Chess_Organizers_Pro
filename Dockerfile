# El producto vivo es Vercel (api/ + client/). Este contenedor empaqueta
# exactamente lo mismo: el API de api/_src y el motor compartido de src/.
# `server/` es un fork histórico y ya no forma parte de la imagen.
FROM node:22-bookworm-slim AS api-build
WORKDIR /app
COPY api/package*.json api/
RUN cd api && npm ci --omit=dev
COPY api/ api/
COPY src/ src/

FROM node:22-alpine AS client-build
WORKDIR /app
COPY client/package*.json client/
RUN cd client && npm ci
COPY client/ client/
RUN cd client && npm run build

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=api-build /app/api ./api
COPY --from=api-build /app/src ./src
COPY --from=client-build /app/client/dist ./client/dist

ENV NODE_ENV=production
ENV PORT=4000
ENV CLIENT_DIST=/app/client/dist

EXPOSE 4000

CMD ["node", "api/_src/index.js"]
