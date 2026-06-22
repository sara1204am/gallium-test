---
name: docker-compose
description: Docker Compose v2 for the Gallium dev stack (PostgreSQL 16, Redis 7, MinIO, Portainer). Use when adding a new service to docker-compose.yml, configuring healthchecks, volumes, networks, profiles (dev/prod), secrets via .env, or debugging service startup. Covers the existing docker-compose.yml + docker-compose.prod.yml + docker-compose.portainer.yml layering.
license: MIT
metadata:
  author: docker
  version: "2.0"
---

# Docker Compose (Gallium stack)

Three compose files layer on top of each other:

- `docker-compose.yml` — base dev stack (postgres + redis + minio + portainer).
- `docker-compose.portainer.yml` — adds Portainer CE for stack management.
- `docker-compose.prod.yml` — production overrides (restart policies, no port mapping on db).

Use `--env-file .env` for secrets.

## Current Services

| Service | Port (dev) | Image | Notes |
|---|---|---|---|
| ga10-postgres | 5432 | postgres:16-alpine | healthcheck with `pg_isready` |
| ga10-redis | 6379 | redis:7-alpine | healthcheck with `redis-cli ping` |
| ga10-minio | 9000/9001 | minio/minio | data + console |
| ga10-portainer | 9443 | portainer/portainer-ce | optional, via profile |

## Add a New Service

```yaml
# docker-compose.yml
services:
  ga10-meilisearch:
    image: getmeili/meilisearch:v1.6
    container_name: ga10-meilisearch
    restart: unless-stopped
    environment:
      MEILI_MASTER_KEY: ${MEILI_MASTER_KEY}
      MEILI_NO_ANALYTICS: "true"
    volumes:
      - meili_data:/meili_data
    ports:
      - "7700:7700"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:7700/health"]
      interval: 10s
      timeout: 3s
      retries: 5
    depends_on:
      ga10-postgres:
        condition: service_healthy

volumes:
  meili_data:
```

Conventions:
- Container name always `ga10-<service>`.
- Healthcheck required for any service that another depends on.
- Use `condition: service_healthy` (not just `service_started`).
- `restart: unless-stopped` for dev; `always` for prod (via override).

## Profiles

Use profiles for optional services:

```yaml
services:
  ga10-portainer:
    profiles: ["portainer"]
    ...
```

Activate with `docker compose --profile portainer up`.

## Override (prod)

`docker-compose.prod.yml`:

```yaml
services:
  ga10-postgres:
    restart: always
    ports: []  # no host port in prod
  ga10-minio:
    restart: always
    environment:
      MINIO_ROOT_USER: ${MINIO_ROOT_USER_PROD}
      MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD_PROD}
```

Use with `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`.

## Reset (full)

```bash
docker compose down -v       # ⚠ drops volumes
docker compose up -d
```

Before resetting, ask the user to confirm — this is destructive.

## Anti-Patterns

1. **Hardcoding credentials** in compose — use `${ENV_VAR}` and add to `.env.example`.
2. **`depends_on: service_started`** — does not wait for health; use `service_healthy`.
3. **Mounting `./.env` as a volume** — environment interpolation works without it; only mount if the service reads it directly.
4. **One giant compose file** — split with `-f` overlays for dev/prod.
5. **Forgetting `container_name`** — without it, docker generates a random suffix and references break.

## Useful Commands

```bash
docker compose ps
docker compose logs -f ga10-postgres
docker compose exec ga10-postgres psql -U ga10 -d ga10
docker compose exec ga10-redis redis-cli ping
docker compose exec ga10-minio mc alias list
```

## Reference

- https://docs.docker.com/compose/
- Project: `docker-compose.yml`, `docker-compose.portainer.yml`, `docker-compose.prod.yml`
