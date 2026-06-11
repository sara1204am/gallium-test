'use client';

import { AppDialog } from '@/components/ui/AppDialog';
import { KeyHistoryList } from '../edit-panel/KeyHistoryList';

export interface KeyHistoryModalProps {
  open: boolean;
  keyId: string | null;
  onClose: () => void;
}

export function KeyHistoryModal({ open, keyId, onClose }: KeyHistoryModalProps) {
  return (
    <AppDialog header="Key history" visible={open} onHide={onClose} className="tm-root" style={{ width: 580, maxWidth: '95vw' }} modal dismissableMask>
      <div style={{ padding: '4px 0' }}>
        <KeyHistoryList keyId={keyId} />
      </div>
    </AppDialog>
  );
}
