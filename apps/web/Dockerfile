# =====================================================================
# Gallium Web — Next.js 15 Standalone
# Build context: monorepo root
#   docker build -f apps/web/Dockerfile -t ga10-web .
# =====================================================================

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@latest --activate

# ---- deps: install only production + dev deps needed for build ----
FROM base AS deps
WORKDIR /repo

# Copy workspace manifests first (layer cache)
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/web/package.json            ./apps/web/package.json
COPY apps/worker/package.json         ./apps/worker/package.json
COPY packages/shared/package.json     ./packages/shared/package.json

RUN pnpm install --frozen-lockfile

# ---- builder: compile ----
FROM base AS builder
WORKDIR /repo

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV ENABLE_SW=1

# Build-time public variables — embedded into the Next.js bundle at build time.
# Pass via: docker build --build-arg NEXT_PUBLIC_APP_URL=https://...
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_WORKER_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_WORKER_URL=$NEXT_PUBLIC_WORKER_URL

# Server-env vars required during Next.js "Collecting page data" phase.
# These are stub/placeholder values used only to satisfy Zod schema validation
# at build time — actual values are injected at runtime via the container env.
ARG DATABASE_URL="postgresql://ga10:placeholder@localhost:5432/ga10"
ARG REDIS_URL="redis://:placeholder@localhost:6379"
ARG JWT_SECRET="00000000000000000000000000000000placeholder_build_secret_00000"
ARG MINIO_ENDPOINT="http://localhost:9000"
ARG MINIO_ACCESS_KEY="placeholder"
ARG MINIO_SECRET_KEY="placeholder"
ARG MINIO_BUCKET="ga10-dms"
ENV DATABASE_URL=$DATABASE_URL
ENV REDIS_URL=$REDIS_URL
ENV JWT_SECRET=$JWT_SECRET
ENV MINIO_ENDPOINT=$MINIO_ENDPOINT
ENV MINIO_ACCESS_KEY=$MINIO_ACCESS_KEY
ENV MINIO_SECRET_KEY=$MINIO_SECRET_KEY
ENV MINIO_BUCKET=$MINIO_BUCKET

COPY --from=deps /repo/node_modules              ./node_modules
COPY --from=deps /repo/apps/web/node_modules     ./apps/web/node_modules
COPY --from=deps /repo/packages/shared/node_modules ./packages/shared/node_modules

# Copy full source (needed for Next.js build)
COPY . .

# Re-generate Prisma client from the real schema (the postinstall in deps stage ran without it).
RUN pnpm --filter @ga10/web exec prisma generate --schema=./prisma/schema.prisma

RUN pnpm --filter @ga10/web build

# ---- runner: minimal production image ----
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
    && adduser  --system --uid 1001 nextjs

# Standalone output mirrors the monorepo structure:
#   .next/standalone/apps/web/server.js
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/standalone        ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/static            ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/public                  ./apps/web/public

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "apps/web/server.js"]
