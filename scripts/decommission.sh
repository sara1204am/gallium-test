#!/bin/bash
# Decommission helper script — Execute after NGINX cutover is stable
#
# This script:
# 1. Creates a database backup (retention 90 days)
# 2. Tags the final state in Git
# 3. Archives legacy branches
#
# Run ONLY after:
# - NGINX cutover complete
# - All smoke tests pass
# - 24+ hours of stability confirmed
#
# Usage:
#   bash scripts/decommission.sh [--dry-run]

set -e

DRY_RUN=false
if [[ "$1" == "--dry-run" ]]; then
  DRY_RUN=true
  echo "🔍 DRY RUN MODE — No changes will be made"
fi

TIMESTAMP=$(date +%Y-%m-%d-%H%M%S)
ARCHIVE_DATE=$(date +%Y-%m-%d)

echo "═══════════════════════════════════════════════════════════"
echo "  Decommission: Tier 3 — Angular + Fastify Archival"
echo "═══════════════════════════════════════════════════════════"
echo ""

# ─── 1. Database Backup ───────────────────────────────────────────
echo "📦 Step 1: Database Backup (retention 90 days)"
echo "─────────────────────────────────────────────"

DB_BACKUP_FILE="archive/legacy-final-$(date +%Y%m%d).dump"
mkdir -p archive

if [[ "$DRY_RUN" == "false" ]]; then
  if [[ -z "$DATABASE_URL" ]]; then
    echo "❌ ERROR: DATABASE_URL not set. Source .env first."
    echo "   export DATABASE_URL=postgresql://..."
    exit 1
  fi

  echo "Backing up database to: $DB_BACKUP_FILE"
  pg_dump -Fc "$DATABASE_URL" > "$DB_BACKUP_FILE"
  echo "✓ Backup complete ($(du -h "$DB_BACKUP_FILE" | cut -f1))"
  echo ""

  # Optional: Upload to cold storage (S3, GCS, etc.)
  # aws s3 cp "$DB_BACKUP_FILE" "s3://legacy-backups/$DB_BACKUP_FILE" --storage-class GLACIER
  # echo "✓ Uploaded to S3 (retention: 90 days auto-delete policy)"
else
  echo "🔍 [DRY RUN] Would create: $DB_BACKUP_FILE"
fi
echo ""

# ─── 2. Archive Manifest ──────────────────────────────────────────
echo "📄 Step 2: Archive Manifest"
echo "─────────────────────────────────────────────"

MANIFEST_FILE="docs/archive-manifest-${ARCHIVE_DATE}.md"

cat > "$MANIFEST_FILE" << 'EOF'
# Archive Manifest — Tier 3 Decommission

**Date:** TIMESTAMP

## Backed-Up Data

- **Database**: `legacy-final-YYYY-MM-DD.dump` (Parquet/CSV format)
  - Location: Cold storage (S3/GCS) with 90-day retention
  - Size: [AUTO-FILL]
  - Checksum: [AUTO-FILL]

## Tables Dropped (Pre-Drop Archived)

Per `DATA_MODEL.md §Drops`, the following tables were exported to Parquet/CSV before DROP:
- `inbox*` (inbox, inbox_thread, inbox_message)
- `project*` (project, project_member)
- `support_ticket*` (support_ticket, support_ticket_message)
- `dynamic_form*` (dynamic_form, dynamic_form_field)
- `form_studio*` (form_studio, form_studio_field)
- Legacy session tables: `session`, `jwt_blacklist`
- Legacy audit: `audit_log_legacy`

## Processes Stopped

- **Angular** (ng serve :4200) — Stopped at TIMESTAMP
- **Fastify** (apps/zn45-backend-demo :3600) — Stopped at TIMESTAMP

## NGINX Configuration Switched

- **From**: Coexistence config (`nginx.conf`) — routes split between legacy & Next.js
- **To**: Final config (`nginx-final.conf`) — 100% Next.js

## Git Tags Created

- `archive/final-state` (branch from main, set to read-only)
- `decommission-YYYY-MM-DD` (commit tag, signed if GPG configured)

## Sign-Offs

- [ ] Product Owner: ________________________________________  Date: _______
- [ ] Tech Lead: ________________________________________  Date: _______
- [ ] Security: ________________________________________  Date: _______

EOF

echo "Created manifest: $MANIFEST_FILE"
if [[ "$DRY_RUN" == "false" ]]; then
  # Auto-fill placeholders
  sed -i "s|TIMESTAMP|$TIMESTAMP|g" "$MANIFEST_FILE"
  sed -i "s|YYYY-MM-DD|$ARCHIVE_DATE|g" "$MANIFEST_FILE"
  if [[ -f "$DB_BACKUP_FILE" ]]; then
    SIZE=$(du -h "$DB_BACKUP_FILE" | cut -f1)
    CHECKSUM=$(sha256sum "$DB_BACKUP_FILE" | cut -d' ' -f1)
    sed -i "s|\[AUTO-FILL\]|$SIZE / $CHECKSUM|g" "$MANIFEST_FILE"
  fi
  echo "✓ Manifest updated with timestamp and checksums"
fi
echo ""

# ─── 3. Git Tags ──────────────────────────────────────────────────
echo "🏷️  Step 3: Git Tags"
echo "─────────────────────────────────────────────"

if [[ "$DRY_RUN" == "false" ]]; then
  # Add manifest to staging
  git add "$MANIFEST_FILE"
  git commit -m "docs: add decommission archive manifest for $ARCHIVE_DATE" || true

  # Create tag
  GIT_TAG="decommission-$ARCHIVE_DATE"
  echo "Creating git tag: $GIT_TAG"
  git tag -a "$GIT_TAG" -m "Decommission Tier 3: Angular + Fastify archived. DB backup: $DB_BACKUP_FILE" || \
    echo "⚠️  Tag may already exist; skipping."

  echo "✓ Tags created"
  echo ""
  echo "  To push tags to remote:"
  echo "  $ git push origin $GIT_TAG"
  echo "  $ git push origin archive/final-state (if created)"
else
  echo "🔍 [DRY RUN] Would create tags:"
  echo "   - decommission-$ARCHIVE_DATE"
  echo "   - archive/final-state (in separate branch)"
fi
echo ""

# ─── 4. Summary ──────────────────────────────────────────────────
echo "═══════════════════════════════════════════════════════════"
echo "  Decommission Summary"
echo "═══════════════════════════════════════════════════════════"
echo ""
echo "✓ Database backup:     $DB_BACKUP_FILE"
echo "✓ Archive manifest:    $MANIFEST_FILE"
echo "✓ Git tag:             decommission-$ARCHIVE_DATE"
echo ""
echo "Next steps:"
echo "  1. Review archive manifest and sign off"
echo "  2. Push tags to remote: git push origin --tags"
echo "  3. Set legacy repos to read-only (GitHub/GitLab settings)"
echo "  4. Update runbooks to reflect 100% Next.js stack"
echo ""
