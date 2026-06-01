import type { Datasource } from '@ga10/shared';

// Shape accepted by POST /api/reports/datasources/preview.
export interface PreviewRequest {
  type: 'internal' | 'prisma-query' | 'rest-api' | 'graphql';
  queryKey?: string;
  model?: string;
  where?: Record<string, unknown>;
  select?: string[];
  orderBy?: Record<string, 'asc' | 'desc'>;
  take?: number;
  url?: string;
  graphqlQuery?: string;
  params: Record<string, unknown>;
}

// The wizard only ever passes internal/prisma-query/rest-api datasources (static is filtered out).
export function buildPreviewRequest(ds: Datasource, params: Record<string, unknown>): PreviewRequest {
  return {
    type: ds.type as PreviewRequest['type'],
    queryKey: ds.queryKey,
    model: ds.model,
    where: ds.where,
    select: ds.select,
    orderBy: ds.orderBy,
    take: 50,
    url: ds.url,
    graphqlQuery: ds.graphqlQuery,
    params,
  };
}
