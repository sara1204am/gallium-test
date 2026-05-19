// Alert channel — server-push only.
// Job workers (or route handlers via a BullMQ queue) call hub.emit(...) to
// push `alert:new` to the target user/office channel. No inbound handling needed.
// This file exists as documentation of the pattern and as the import point for
// future alert-specific logic (e.g. deduplication, rate-limiting per socket).
export {};
