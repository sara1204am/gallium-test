// Vitest shim — `server-only` exists only as a Next.js compile-time guard
// (it throws if imported from a client bundle). In Node-based test runs we
// just need the module to load successfully; this empty re-export does that
// without leaking any false guarantees.
export {};
