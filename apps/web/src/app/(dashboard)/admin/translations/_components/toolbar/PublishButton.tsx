'use client';

import { useEffect, useState } from 'react';
import { getVersionDiff } from '@/lib/api/translations';
import { Btn } from '../ui';

export interface PublishButtonProps {
  onOpen: () => void;
}

export function PublishButton({ onOpen }: PublishButtonProps) {
  const [draftCount, setDraftCount] = useState(0);

  useEffect(() => {
    let cancel = false;
    const load = async () => {
      try {
        const diff = await getVersionDiff();
        if (cancel) return;
        setDraftCount(diff.newKeys + diff.modifiedKeys + diff.deletedKeys);
      } catch {
        // ignore
      }
    };
    void load();
    const t = setInterval(() => void load(), 30_000);
    return () => {
      cancel = true;
      clearInterval(t);
    };
  }, []);

  return (
    <Btn
      variant="publish"
      icon="publish"
      onClick={onOpen}
      badge={draftCount > 0 ? draftCount : undefined}
      title={draftCount === 0 ? 'No drafts to publish' : `${draftCount} pending changes`}
    >
      Publish
    </Btn>
  );
}
