# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# Multi-stage build for the stateless Stock Compare API (health-first dev pilot).
# Do not pass or bake TIINGO_API_TOKEN into the image; supply it at runtime via
# Azure Key Vault / Managed Identity only after the live-data gate is approved.

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /app

RUN npm install --global --allow-scripts=pnpm pnpm@12.31.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY patches patches
COPY apps/api/package.json apps/api/package.json
COPY packages/core/package.json packages/core/package.json

RUN pnpm install --filter @stock-compare/api... --frozen-lockfile

COPY apps/api/src apps/api/src
COPY packages/core/src packages/core/src

RUN pnpm build:api

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

COPY --from=build --chown=node:node /app/apps/api/dist/server.mjs ./server.mjs

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.mjs"]
