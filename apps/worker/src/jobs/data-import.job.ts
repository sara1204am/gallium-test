// data-import.job.ts — DEPRECATED as of unified-import-v2.
//
// This file is intentionally a no-op shim. The single `data-import` queue
// was split into two stages:
//
//   1. `data-import-validate` (apps/worker/src/jobs/data-import-validate.job.ts)
//      — streams the uploaded file, validates rows, populates fieldErrors +
//      diffJson, and flips validationStatus on the batch.
//   2. `data-import-execute` (apps/worker/src/jobs/data-import-execute.job.ts)
//      — applies the batch against the target model, with FK resolution for
//      MULTI-level batches and a pre-image snapshot in entity_version_log.
//
// The producer in apps/web still calls `dataImportQueue.add(...)` for
// backward compatibility; new code should enqueue the two new queues
// instead. See apps/web/src/server/queues/data-import.queue.ts for the
// matching deprecation note on the producer side.
//
// If you need to revive the old behaviour, search the git history for the
// last non-shim version of this file.
import { logger } from '../logger';

// Touched on import so bundlers tree-shake correctly and ops can see the
// deprecation in the worker startup log.
logger.warn(
  'data-import job: this queue is deprecated. Use data-import-validate + data-import-execute.',
);
