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

RUN pnpm install --frozen-lockfile

# ---- builder ----
FROM base AS builder
WORKDIR /repo

COPY --from=deps /repo/node_modules               ./node_modules
COPY --from=deps /repo/apps/web/node_modules      ./apps/web/node_modules
COPY --from=deps /repo/apps/worker/node_modules   ./apps/worker/node_modules
COPY --from=deps /repo/packages/shared/node_modules ./packages/shared/node_modules

COPY . .

# Re-generate Prisma client from the real schema (the postinstall in deps stage ran without it).
# DISABLE_ERD=true skips the prisma-erd-generator diagram step, which would
# otherwise require Chrome/puppeteer (not installed in this build stage). The
# worker only needs the generated Prisma client, not the ERD SVG.
RUN DISABLE_ERD=true pnpm --filter @ga10/web exec prisma generate --schema=./prisma/schema.prisma

RUN pnpm --filter @ga10/worker build

# ---- runner ----
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

# System libs:
#  - tesseract: OCR (tesseract.js)
#  - libreoffice + fonts: DOCX→PDF conversion for the reports document-import
#    feature (F2b). `soffice --headless --convert-to pdf` runs in this image.
RUN apk add --no-cache \
    tesseract-ocr \
    tesseract-ocr-data-eng \
    tesseract-ocr-data-spa \
    libc6-compat \
    libreoffice \
    ttf-dejavu \
    font-noto

RUN addgroup --system --gid 1001 nodejs \
    && adduser  --system --uid 1001 worker

# LibreOffice needs a writable HOME for its profile when running as non-root.
# The converter also passes -env:UserInstallation per call (belt-and-suspenders).
ENV HOME=/tmp

# Copy compiled JS and production node_modules
COPY --from=builder --chown=worker:nodejs /repo/apps/worker/dist        ./dist
COPY --from=builder --chown=worker:nodejs /repo/apps/worker/node_modules ./node_modules
# shared is resolved at build time via tsc, no runtime copy needed

USER worker

EXPOSE 4400
ENV WORKER_PORT=4400

CMD ["node", "dist/index.js"]
