# =====================================================================
# Gallium Worker — Node.js 22 (ws + BullMQ + scheduler)
# Build context: monorepo root
#   docker build -f apps/worker/Dockerfile -t ga10-worker .
# =====================================================================

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@latest --activate

# ---- deps ----
FROM base AS deps
WORKDIR /repo

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/web/package.json            ./apps/web/package.json
COPY apps/worker/package.json         ./apps/worker/package.json
COPY packages/shared/package.json     ./packages/shared/package.json
COPY packages/mcp-runtime/package.json ./packages/mcp-runtime/package.json

RUN pnpm install --frozen-lockfile

# ---- builder ----
FROM base AS builder
WORKDIR /repo

COPY --from=deps /repo/node_modules               ./node_modules
COPY --from=deps /repo/apps/web/node_modules      ./apps/web/node_modules
COPY --from=deps /repo/apps/worker/node_modules   ./apps/worker/node_modules
COPY --from=deps /repo/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps /repo/packages/mcp-runtime/node_modules ./packages/mcp-runtime/node_modules

COPY . .

# Re-generate Prisma client from the real schema
RUN pnpm --filter @ga10/web exec prisma generate --schema=./prisma/schema.prisma

# Build mcp-runtime (worker imports it as a workspace dep via dist/index.js)
RUN pnpm --filter @ga10/mcp-runtime build

# ---- runner ----
FROM node:22-alpine AS runner
# Mirror monorepo layout so relative tsconfig paths and workspace imports stay valid
WORKDIR /repo

ENV NODE_ENV=production

# tesseract.js requires these system libs for OCR
RUN apk add --no-cache \
    tesseract-ocr \
    tesseract-ocr-data-eng \
    tesseract-ocr-data-spa \
    libc6-compat

RUN addgroup --system --gid 1001 nodejs \
    && adduser  --system --uid 1001 worker

# Root node_modules (pnpm hoisted — contains all workspace deps including zod, etc.)
COPY --from=builder --chown=worker:nodejs /repo/node_modules               ./node_modules
# Per-package node_modules (workspace symlinks + package-specific overrides)
COPY --from=builder --chown=worker:nodejs /repo/apps/worker/node_modules   ./apps/worker/node_modules
COPY --from=builder --chown=worker:nodejs /repo/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder --chown=worker:nodejs /repo/packages/mcp-runtime/node_modules ./packages/mcp-runtime/node_modules

# Worker TS source (tsx runs it directly — no pre-compilation needed)
COPY --from=builder --chown=worker:nodejs /repo/apps/worker/src            ./apps/worker/src
COPY --from=builder --chown=worker:nodejs /repo/apps/worker/tsconfig.json  ./apps/worker/tsconfig.json

# Workspace package sources + compiled mcp-runtime dist
COPY --from=builder --chown=worker:nodejs /repo/packages/shared/src             ./packages/shared/src
COPY --from=builder --chown=worker:nodejs /repo/packages/shared/package.json    ./packages/shared/package.json
COPY --from=builder --chown=worker:nodejs /repo/packages/mcp-runtime/src        ./packages/mcp-runtime/src
COPY --from=builder --chown=worker:nodejs /repo/packages/mcp-runtime/dist       ./packages/mcp-runtime/dist
COPY --from=builder --chown=worker:nodejs /repo/packages/mcp-runtime/package.json ./packages/mcp-runtime/package.json

# Root tsconfig base
COPY --from=builder --chown=worker:nodejs /repo/tsconfig.base.json         ./tsconfig.base.json

# Prisma schema (needed by @prisma/client for query engine path resolution)
COPY --from=builder --chown=worker:nodejs /repo/apps/web/prisma            ./apps/web/prisma

USER worker

WORKDIR /repo/apps/worker

EXPOSE 4400
ENV WORKER_PORT=4400

CMD ["node_modules/.bin/tsx", "src/index.ts"]
