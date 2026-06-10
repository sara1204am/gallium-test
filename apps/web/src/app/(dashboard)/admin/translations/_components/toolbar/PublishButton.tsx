'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getVersionDiff } from '@/lib/api/translations';
import { Btn } from '../ui';

export interface PublishButtonProps {
  onOpen: () => void;
}

export function PublishButton({ onOpen }: PublishButtonProps) {
  const [draftCount, setDraftCount] = useState(0);
  const tModal = useTranslations('translationManager.modals.publish');
  const tAria = useTranslations('translationManager.shell.aria');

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
    // Wrapper lets the draft-count badge float outside the button, matching the
    // prototype: a surface-filled pill outlined in --tm-publish, top-right.
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <Btn
        variant="publish"
        icon="publish"
        onClick={onOpen}
        title={draftCount === 0 ? tModal('noChanges') : undefined}
        aria-label={tAria('publish')}
      >
        {tModal('publish')}
      </Btn>
      {draftCount > 0 && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -7,
            right: -7,
            minWidth: 19,
            height: 19,
            padding: '0 5px',
            background: 'var(--tm-surface)',
            border: '2px solid var(--tm-publish)',
            color: 'var(--tm-publish)',
            fontSize: 10.5,
            fontWeight: 700,
            borderRadius: 99,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: 1,
          }}
        >
          {draftCount}
        </span>
      )}
    </span>
  );
}
