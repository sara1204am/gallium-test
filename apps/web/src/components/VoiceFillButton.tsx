'use client';

import { useState } from 'react';
import { useVoiceFill, type FieldSpec } from '@/hooks/useVoiceFill';
import { VoiceFillConfirmModal } from './VoiceFillConfirmModal';

interface VoiceFillButtonProps {
  fields: FieldSpec[];
  language?: string;
  onApply: (values: Record<string, string>) => void;
}

export function VoiceFillButton({ fields, language, onApply }: VoiceFillButtonProps) {
  const { status, error, result, startRecording, stopRecording, reset, submit } = useVoiceFill();
  const [showModal, setShowModal] = useState(false);

  const handleClick = async () => {
    if (status === 'idle' || status === 'error') {
      await startRecording();
    } else if (status === 'recording') {
      stopRecording();
      const res = await submit(fields, language);
      if (res && res.extracted.length > 0) {
        setShowModal(true);
      }
    }
  };

  const handleApply = (values: Record<string, string>) => {
    setShowModal(false);
    onApply(values);
    reset();
  };

  const handleCancel = () => {
    setShowModal(false);
    reset();
  };

  const label: Record<typeof status, string> = {
    idle: '🎤 Fill by voice',
    recording: '⏹ Stop recording',
    uploading: 'Uploading…',
    extracting: 'Extracting fields…',
    done: '🎤 Fill by voice',
    error: '🎤 Try again',
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={status === 'uploading' || status === 'extracting'}
        className={`
          inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors
          ${status === 'recording'
            ? 'bg-red-100 text-red-700 border border-red-300 animate-pulse'
            : 'bg-gray-100 text-gray-700 border border-gray-300 hover:bg-gray-200'}
          disabled:opacity-50
        `}
        aria-label={status === 'recording' ? 'Stop voice recording' : 'Start voice fill'}
      >
        {label[status]}
      </button>

      {error && (
        <p className="text-xs text-red-500 mt-1">
          {error === 'mic_access_denied'
            ? 'Microphone access denied.'
            : error === 'ai_feature_disabled'
              ? 'Voice fill is not enabled for this office.'
              : 'Could not process audio. Please try again.'}
        </p>
      )}

      {showModal && result && (
        <VoiceFillConfirmModal
          transcript={result.transcript}
          extracted={result.extracted}
          fields={fields}
          onApply={handleApply}
          onCancel={handleCancel}
        />
      )}
    </>
  );
}
