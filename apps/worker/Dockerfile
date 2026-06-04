# =====================================================================
# Gallium Worker — Node.js 22 (ws + BullMQ + scheduler), run via tsx.
# Build context: monorepo root
#   docker build -f apps/worker/Dockerfile -t ga10-worker .
#
# The monorepo is consumed as TS SOURCE everywhere (Next + tsx), NOT compiled to
# dist — `tsc` to ./dist nests the output and does not rewrite the @ga10/* path
# aliases, so `node dist/...` cannot resolve workspace imports at runtime. This
# image therefore runs the worker source directly with tsx (same as `pnpm start`
# and the dev loop).
# =====================================================================

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@latest --activate

# ---- deps: install the FULL workspace (every package.json) ----
FROM base AS deps
WORKDIR /repo

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/web/package.json             apps/web/package.json
COPY apps/worker/package.json          apps/worker/package.json
COPY packages/shared/package.json      packages/shared/package.json
COPY packages/mcp-runtime/package.json packages/mcp-runtime/package.json
COPY packages/mcp/package.json         packages/mcp/package.json

RUN pnpm install --frozen-lockfile

# ---- builder: complete node_modules + source + Prisma client ----
FROM base AS builder
WORKDIR /repo

# Whole installed tree from deps (root .pnpm store + every workspace package's
# node_modules with their symlinks). node_modules are excluded from the build
# context by .dockerignore, so the `COPY . .` below overlays only source.
COPY --from=deps /repo/ ./
COPY . .

# Re-generate the Prisma client. DISABLE_ERD=true skips the prisma-erd-generator
# diagram step (it would require Chrome/puppeteer, not installed here).
RUN DISABLE_ERD=true pnpm --filter @ga10/web exec prisma generate --schema=./prisma/schema.prisma

# ---- runner: LibreOffice + run via tsx ----
# Built FROM the builder so the full repo, installed workspace links, and the
# generated Prisma client are all present and proven to resolve.
FROM builder AS runner

ENV NODE_ENV=production
# LibreOffice (run as root here) needs a writable HOME for its profile; the
# converter also passes -env:UserInstallation per call (belt-and-suspenders).
ENV HOME=/tmp

# Puppeteer (report-generate PDF engine, report-generate.job.ts) drives the
# system Chromium installed below — NOT its own bundled download. Puppeteer's
# Chrome-for-Testing build is glibc-only and will not run on Alpine/musl, so we
# skip the download and point Puppeteer at Alpine's chromium (whose major tracks
# the version Puppeteer expects). CHROMIUM_PATH is read into puppeteer.launch's
# executablePath; --no-sandbox is already passed at the launch site.
ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV CHROMIUM_PATH=/usr/bin/chromium-browser

# System libs:
#  - tesseract: OCR (tesseract.js)
#  - libreoffice + fonts: DOCX→PDF conversion for the reports document-import
#    feature (F2b). `soffice --headless --convert-to pdf` runs in this image.
#  - chromium + nss/freetype/harfbuzz/ttf-freefont: HTML→PDF report generation
#    via Puppeteer (report-generate). These are the runtime deps Chromium needs.
RUN apk add --no-cache \
    tesseract-ocr \
    tesseract-ocr-data-eng \
    tesseract-ocr-data-spa \
    libc6-compat \
    libreoffice \
    ttf-dejavu \
    font-noto \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

EXPOSE 4400
ENV WORKER_PORT=4400
WORKDIR /repo/apps/worker

# `pnpm start` → `tsx --env-file-if-exists=../../.env src/index.ts`. In the image
# there is no ../../.env (env comes from compose), so the flag is a no-op.
CMD ["pnpm", "start"]
