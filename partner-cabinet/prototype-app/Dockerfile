# syntax=docker/dockerfile:1
# Build context is MED/, because the frontend imports ../design-system.
FROM node:22-bookworm-slim AS workspace
RUN npm install --global @pnpm/exe@12.16.1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prototype-app/package.json ./prototype-app/
COPY web/packages/design-system/*.tgz ./web/packages/design-system/

FROM workspace AS build
RUN --mount=type=cache,target=/pnpm/store pnpm --filter ad-platform-prototype install --frozen-lockfile --store-dir /pnpm/store
WORKDIR /app/prototype-app
COPY design-system /app/design-system
COPY prototype-app/ ./
ARG VITE_METRIKA_ID=
ARG VITE_YANDEX_MAPS_API_KEY=
ARG VITE_MAP_TILE_URL=
ENV VITE_METRIKA_ID=$VITE_METRIKA_ID
RUN pnpm test && pnpm build

# В веб-образ попадёт только сборка, которую проверил браузер.
FROM mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579 AS landing-check
WORKDIR /app/prototype-app
RUN --network=none --mount=type=bind,from=build,source=/app,target=/app,rw \
    node --test scripts/landing-carnica.e2e.mjs && cp -r dist /verified-dist

FROM workspace AS api-dependencies
RUN --mount=type=cache,target=/pnpm/store pnpm --filter ad-platform-prototype install --prod --frozen-lockfile --store-dir /pnpm/store
WORKDIR /app/prototype-app

FROM api-dependencies AS api
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-rus && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=8787 DB_PATH=/data/demo.sqlite
COPY --chown=node:node prototype-app/server ./server
COPY --chown=node:node prototype-app/shared ./shared
COPY --chown=node:node prototype-app/public/docs ./public/docs
COPY --chown=node:node design-system/fonts/beelinesans-regular.ttf /app/design-system/fonts/beelinesans-regular.ttf
COPY --chown=node:node prototype-app/docs/campaign-offer-rules.md prototype-app/docs/offer-image-prompt.md ./docs/
COPY --chown=node:node prototype-app/public/img/offer-variants ./public/img/offer-variants
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.ts"]

FROM caddy:2-alpine AS web
COPY --from=landing-check /verified-dist /srv
COPY prototype-app/deploy/Caddyfile /etc/caddy/Caddyfile
RUN addgroup -S -g 1000 app && adduser -S -u 1000 -G app app && chown -R app:app /data /config
USER app
ENV SITE_ADDRESS=:8080
EXPOSE 8080 8081 8443
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8081/healthz || exit 1
