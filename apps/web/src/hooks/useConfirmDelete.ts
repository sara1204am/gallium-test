import { useState, useCallback } from 'react';

export interface DeleteConfirmation {
  visible: boolean;
  title: string;
  message: string;
  onConfirm: () => Promise<void> | void;
  loading: boolean;
  actionLabel?: string;
  severity?: 'success' | 'info' | 'warning' | 'danger' | 'help' | 'primary' | 'secondary' | 'contrast';
}

export function useConfirmDelete() {
  const [confirmation, setConfirmation] = useState<DeleteConfirmation | null>(null);

  const showConfirm = useCallback((title: string, message: string, onConfirm: () => Promise<void> | void, actionLabel?: string, severity?: DeleteConfirmation['severity']) => {
    setConfirmation({
      visible: true,
      title,
      message,
      onConfirm,
      loading: false,
      actionLabel,
      severity,
    });
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!confirmation) return;

    setConfirmation(prev => prev ? { ...prev, loading: true } : null);
    try {
      await confirmation.onConfirm();
      setConfirmation(null);
    } finally {
      setConfirmation(prev => prev ? { ...prev, loading: false } : null);
    }
  }, [confirmation]);

  const handleCancel = useCallback(() => {
    setConfirmation(null);
  }, []);

  return {
    confirmation,
    showConfirm,
    handleConfirm,
    handleCancel,
  };
}
