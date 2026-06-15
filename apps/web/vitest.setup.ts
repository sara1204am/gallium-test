// Provide an in-memory IndexedDB so Dexie-backed code (form autosave / preview
// draft store) works under jsdom — without this the PreviewDrawer tests throw
// `DatabaseClosedError: IndexedDB API missing`. Harmless in the node env.
import 'fake-indexeddb/auto';

// Test env. Loaded before any source module so `src/server/env.ts` can parse.
// No real network/DB connections are made in unit tests; URLs are placeholders.
// Bracket-notation assignment sidesteps the readonly NODE_ENV in modern @types/node.
const E = process.env as Record<string, string>;
E.NODE_ENV = 'test';
E.DATABASE_URL = 'postgresql://test:test@localhost:5433/test';
E.REDIS_URL = 'redis://localhost:6380';
E.JWT_SECRET = '0'.repeat(64);
E.CSRF_SECRET = '0'.repeat(64);
E.JWT_EXPIRES_IN = '1d';
E.JWT_REFRESH_EXPIRES_IN = '7d';
E.LOG_LEVEL = 'error';
// MinIO/storage env — `src/server/storage/env.ts` parses these at module
// load; tests that transitively import the storage client need them stubbed.
E.MINIO_ENDPOINT = 'http://localhost:9000';
E.MINIO_ACCESS_KEY = 'test-access-key';
E.MINIO_SECRET_KEY = 'test-secret-key';
E.MINIO_BUCKET = 'test-bucket';
