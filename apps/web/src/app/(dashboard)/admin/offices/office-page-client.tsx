'use client';

import { OfficeTreeClient } from './office-tree-client';

// The list/DataBrowser view was removed in the offices refactor (DESIGN §12 P1).
// The Tree/Map toggle is introduced in Phase 3/4; for now the tree is the only view.
export function OfficePageClient() {
  return <OfficeTreeClient />;
}
