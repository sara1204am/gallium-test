// Shared query type, extracted from the barrel (`index.ts`) so the member query
// files can import it without forming an index ↔ member import cycle.
export type QueryFn = (params: Record<string, unknown>, userId: string) => Promise<unknown[]>;
