# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# Multi-stage build for the static Expo web export served via unprivileged nginx.
# The bundle calls the API on its own origin; nginx proxies /v1/ to API_UPSTREAM.

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /app

ENV EXPO_NO_TELEMETRY=1

RUN npm install --global --allow-scripts=pnpm pnpm@12.31.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY patches patches
COPY apps/client/package.json apps/client/package.json
COPY packages/core/package.json packages/core/package.json

RUN pnpm install --filter @stock-compare/client... --frozen-lockfile

COPY apps/client/app.json apps/client/tsconfig.json apps/client/
COPY apps/client/src apps/client/src
COPY packages/core/src packages/core/src

ENV EXPO_PUBLIC_API_URL=same-origin

RUN pnpm build:web

FROM nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS runtime
USER nginx

ENV API_UPSTREAM=http://127.0.0.1:3000 \
    PUBLIC_PREVIEW=off

COPY apps/client/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/client/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["wget", "-qO-", "http://127.0.0.1:8080/healthz"]
