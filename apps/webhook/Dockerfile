FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.27.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile \
    && pnpm --filter @forgeiq/webhook... build \
    && pnpm deploy --filter @forgeiq/webhook --prod /tmp/forgeiq-webhook

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV FORGEIQ_MIGRATIONS_DIR=/app/migrations
COPY --from=build /tmp/forgeiq-webhook/node_modules ./node_modules
COPY --from=build /tmp/forgeiq-webhook/dist ./dist
COPY --from=build /tmp/forgeiq-webhook/package.json ./package.json
COPY --from=build /app/packages/github/migrations ./migrations
RUN groupadd --gid 10001 forgeiq \
    && useradd --uid 10001 --gid forgeiq --home-dir /app --shell /usr/sbin/nologin forgeiq \
    && chown -R forgeiq:forgeiq /app
USER 10001:10001
EXPOSE 3000
CMD ["node", "dist/cli.js"]
