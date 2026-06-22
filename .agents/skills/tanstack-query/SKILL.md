---
name: tanstack-query
description: TanStack Query v5 for React/Next.js 15 data fetching. Use when building or refactoring data fetching with useQuery, useMutation, useInfiniteQuery, queryClient, persistClient, prefetchQuery, hydration, or when designing server-state architecture. Covers the @tanstack/react-query patterns this project uses (v5.100.9 + async-storage-persister + react-query-persist-client).
license: MIT
metadata:
  author: tanstack
  version: "5.0"
---

# TanStack Query v5

Server-state management for React. The project uses `v5.100.9` + `react-query-persist-client` + `query-async-storage-persister`.

## When to Apply

- Any new data-fetching hook on the client
- Cache invalidation strategy after a mutation
- Persisting queries across page reloads / offline
- Server-side prefetching + hydration in Next.js 15
- Optimistic updates

## Provider Setup (already in repo)

```tsx
// apps/web/src/components/providers/query-provider.tsx
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, gcTime: 1000 * 60 * 60 * 24 } },
})
const persister = createAsyncStoragePersister({ storage: AsyncStorage })
<PersistQueryClientProvider client={queryClient} persistOptions={{ persister }}>
  {children}
</PersistQueryClientProvider>
```

## Query Key Conventions

Always use a **typed factory** colocated with the service:

```ts
// apps/web/src/server/services/beneficiaries.query-keys.ts
export const beneficiariesKeys = {
  all: ['beneficiaries'] as const,
  list: (filters: BeneficiaryFilters) => [...beneficiariesKeys.all, 'list', filters] as const,
  detail: (id: string) => [...beneficiariesKeys.all, 'detail', id] as const,
}
```

This makes invalidation trivial: `queryClient.invalidateQueries({ queryKey: beneficiariesKeys.all })`.

## useQuery — the default pattern

```tsx
const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: beneficiariesKeys.detail(id),
  queryFn: () => api.beneficiaries.get(id),
  enabled: !!id,
  staleTime: 5 * 60 * 1000, // override default for slow-changing data
})
```

## useMutation + invalidation

```tsx
const queryClient = useQueryClient()
const update = useMutation({
  mutationFn: api.beneficiaries.update,
  onSuccess: (data, vars) => {
    queryClient.invalidateQueries({ queryKey: beneficiariesKeys.detail(vars.id) })
    queryClient.invalidateQueries({ queryKey: beneficiariesKeys.lists() })
  },
})
```

## Optimistic Updates

```tsx
const remove = useMutation({
  mutationFn: api.beneficiaries.remove,
  onMutate: async (id) => {
    await queryClient.cancelQueries({ queryKey: beneficiariesKeys.lists() })
    const prev = queryClient.getQueryData(beneficiariesKeys.lists())
    queryClient.setQueryData(beneficiariesKeys.lists(), (old) => old?.filter(b => b.id !== id))
    return { prev }
  },
  onError: (_e, _v, ctx) => queryClient.setQueryData(beneficiariesKeys.lists(), ctx?.prev),
  onSettled: () => queryClient.invalidateQueries({ queryKey: beneficiariesKeys.lists() }),
})
```

## SSR — Next.js 15 prefetch + hydrate

In RSC:

```tsx
const queryClient = getQueryClient()
await queryClient.prefetchQuery({ queryKey, queryFn })
const dehydrated = dehydrate(queryClient)
return <HydrationBoundary state={dehydrated}><Client /></HydrationBoundary>
```

## Anti-Patterns to Avoid

1. **Never** put `queryFn` inline if it does fetches — extract to `services/` (testable + cacheable).
2. **Don't** use array index in query keys: `['list', page]` breaks when pages are removed.
3. **Don't** `setQueryData` without preserving a `previousData` rollback path.
4. **Don't** use `useQuery` for purely synchronous derived data — use `useMemo` instead.

## Reference

- https://tanstack.com/query/latest
- https://tkdodo.eu/blog/practical-react-query (TkDodo — canonical patterns)
- `apps/web/src/components/providers/query-provider.tsx` (this repo's provider)
