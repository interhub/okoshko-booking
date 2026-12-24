FROM node:22.24.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY shared shared
COPY web web
RUN npm run build

FROM node:22.24.0-alpine
WORKDIR /app
ENV NODE_ENV=production DATABASE_FILE=/data/okoshko.db
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force && mkdir /data && chown node:node /data
COPY shared shared
COPY server/src server/src
COPY --from=build /app/web/dist web/dist
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server/src/main.ts"]
