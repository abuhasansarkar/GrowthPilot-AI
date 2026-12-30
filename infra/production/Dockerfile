# One image runs the web app, the API, the worker, the monitor and the operator commands.
FROM node:26.13.0-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && npm install -g pnpm@10.34.10
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/schema.prisma packages/db/
COPY packages/evals/package.json packages/evals/
COPY packages/providers/package.json packages/providers/
COPY packages/ui/package.json packages/ui/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
# The web app reads the API address while it is built.
ENV API_URL=http://api:4000
RUN pnpm generate && pnpm build

FROM base AS packages
RUN pnpm install --frozen-lockfile --prod \
  && pnpm exec prisma generate --schema packages/db/schema.prisma

FROM base AS app
ENV NODE_ENV=production
COPY --from=packages /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY --from=build --exclude=cache /app/apps/web/.next apps/web/.next
COPY apps/web/public apps/web/public
COPY apps/web/next.config.mjs apps/web/
COPY packages/contracts/headers.json packages/contracts/
COPY packages/db/migrations packages/db/migrations
USER node
CMD ["node", "dist/apps/api/main.js"]

FROM postgres:17-alpine AS backup
RUN apk add --no-cache openssl rclone
COPY --chmod=755 infra/production/backup.sh infra/production/restore.sh /usr/local/bin/
RUN mkdir -p /backups && chown postgres:postgres /backups
USER postgres
ENTRYPOINT []
CMD ["backup.sh"]
