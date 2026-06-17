// Pure helpers for catalog-broadcast, kept free of side-effect imports (redis,
// env) so they are unit-testable in isolation.

/**
 * Map a `catalog:changed:<suffix>` Redis channel to a hub WS channel.
 * 'global' fans out to everyone ('broadcast'); any other suffix is an office id.
 */
export function resolveWsChannel(channel: string): string {
  const suffix = channel.replace('catalog:changed:', '');
  return suffix === 'global' ? 'broadcast' : `office:${suffix}`;
}
