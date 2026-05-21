'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AnnotationCanvas } from './AnnotationCanvas';
import type { UseScreenCaptureReturn } from '@/hooks/useScreenCapture';

interface BugMediaModalProps {
  screenshotBlob: Blob | null;
  capture: UseScreenCaptureReturn;
  onAnnotated: (blob: Blob) => void;
  onSkipScreenshot: () => void;
  onVideoSaved: (blob: Blob) => void;
  onSkipVideo: () => void;
  onDone: () => void;
}

type MediaStep = 'screenshot-preview' | 'annotating' | 'video' | 'done';

export function BugMediaModal({
  screenshotBlob,
  capture,
  onAnnotated,
  onSkipScreenshot,
  onVideoSaved,
  onSkipVideo,
  onDone,
}: BugMediaModalProps) {
  const tBugReporter = useTranslations('bugReporter');
  const [mediaStep, setMediaStep] = useState<MediaStep>(
    screenshotBlob ? 'screenshot-preview' : 'video',
  );

  // GA10 Task 3 — 5s minimum gate. `canStop` flips true once 5s elapsed.
  const remainingSec = Math.max(
    0,
    Math.ceil((capture.minDurationMs - capture.elapsedMs) / 1000),
  );

  const handleAnnotationSave = (blob: Blob) => {
    onAnnotated(blob);
    setMediaStep('video');
  };

  const handleAnnotationCancel = () => {
    setMediaStep('screenshot-preview');
  };

  const handleSkipScreenshot = () => {
    onSkipScreenshot();
    setMediaStep('video');
  };

  const handleVideoStop = () => {
    capture.stopScreenRecording();
    if (capture.videoBlob) onVideoSaved(capture.videoBlob);
    setMediaStep('done');
    onDone();
  };

  const handleSkipVideo = () => {
    onSkipVideo();
    setMediaStep('done');
    onDone();
  };

  if (mediaStep === 'annotating' && screenshotBlob) {
    return (
      <AnnotationCanvas
        screenshotBlob={screenshotBlob}
        onSave={handleAnnotationSave}
        onCancel={handleAnnotationCancel}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
        {/* Screenshot step */}
        {mediaStep === 'screenshot-preview' && screenshotBlob && (
          <>
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-800">Screenshot captured</h2>
              <p className="text-xs text-gray-500 mt-0.5">Add annotations to highlight the issue.</p>
            </div>
            <div className="px-6 py-4">
              <img
                src={URL.createObjectURL(screenshotBlob)}
                alt="Captured screenshot"
                className="w-full max-h-48 object-contain rounded-lg border border-gray-200"
              />
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <button
                type="button"
                onClick={handleSkipScreenshot}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={() => setMediaStep('annotating')}
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Annotate
              </button>
            </div>
          </>
        )}

        {/* Video step */}
        {mediaStep === 'video' && (
          <>
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-800">Record your screen (optional)</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Show the issue in action — up to 30 seconds.
              </p>
            </div>
            <div className="px-6 py-6 flex flex-col items-center gap-4">
              {capture.recordingStatus === 'idle' || capture.recordingStatus === 'error' ? (
                <>
                  {capture.recordingError && (
                    <p className="text-sm text-red-500">{capture.recordingError.replace('NotAllowedError: ', '')}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => void capture.startScreenRecording()}
                    className="px-5 py-2.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 transition-colors"
                  >
                    🔴 Start recording
                  </button>
                </>
              ) : capture.recordingStatus === 'recording' ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="flex items-center gap-2 text-red-600 font-medium animate-pulse">
                    <span className="w-3 h-3 rounded-full bg-red-600" />
                    Recording… {Math.floor(capture.elapsedMs / 1000)}s
                  </div>
                  {!capture.canStop && (
                    <p className="text-xs text-gray-500">
                      {tBugReporter('recordingCountdown', { seconds: remainingSec })}
                    </p>
                  )}
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={handleVideoStop}
                      disabled={!capture.canStop}
                      title={capture.canStop ? undefined : tBugReporter('recordingDisabled')}
                      className="px-4 py-2 text-sm rounded-lg bg-gray-800 text-white hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Stop recording
                    </button>
                    <button
                      type="button"
                      onClick={capture.retakeRecording}
                      className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                      Retake
                    </button>
                  </div>
                </div>
              ) : capture.recordingStatus === 'done' ? (
                <div className="flex flex-col items-center gap-3">
                  <p className="text-sm text-green-600 font-medium">✓ Recording ready</p>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={capture.retakeRecording}
                      className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                      Retake
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (capture.videoBlob) { onVideoSaved(capture.videoBlob); onDone(); } }}
                      className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                    >
                      Use recording
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={handleSkipVideo}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Skip video
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
