FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.27.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile \
    && pnpm --filter @forgeiq/worker... build \
    && pnpm deploy --filter @forgeiq/worker --prod /tmp/forgeiq-worker

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV FORGEIQ_MIGRATIONS_DIR=/app/migrations
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
COPY --from=build /tmp/forgeiq-worker/node_modules ./node_modules
COPY --from=build /tmp/forgeiq-worker/dist ./dist
COPY --from=build /tmp/forgeiq-worker/package.json ./package.json
COPY --from=build /app/packages/github/migrations ./migrations
RUN groupadd --gid 10001 forgeiq \
    && useradd --uid 10001 --gid forgeiq --home-dir /app --shell /usr/sbin/nologin forgeiq \
    && mkdir -p /app/checkouts \
    && chown -R forgeiq:forgeiq /app
USER 10001:10001
ENV FORGEIQ_WORKER_CHECKOUT_DIR=/app/checkouts
CMD ["node", "dist/cli.js"]
