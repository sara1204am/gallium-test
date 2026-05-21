'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { useSupportBot } from '@/hooks/useSupportBot';
import { useScreenCapture } from '@/hooks/useScreenCapture';
import { BugMediaModal } from './BugMediaModal';

type Severity = 'low' | 'medium' | 'high';

export function SupportBotPanel() {
  const bot = useSupportBot();
  const capture = useScreenCapture();
  const t = useTranslations('supportBot');
  const tBugReporter = useTranslations('bugReporter');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [showMedia, setShowMedia] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const handleDescribeNext = async () => {
    if (bot.state.description.trim().length < 3) return;
    await bot.fetchClarifyingQuestions();
  };

  const handleClarifyNext = async () => {
    setCapturing(true);
    const blob = await capture.captureScreenshot();
    setCapturing(false);
    bot.setScreenshotBlob(blob);
    setShowMedia(true);
    bot.nextStep();
  };

  const handleMediaDone = () => {
    setShowMedia(false);
    // Jump to review
    bot.nextStep(); // screenshot → video
    bot.nextStep(); // video → review
  };

  if (bot.state.step === 'closed') {
    // GA10 Task 3 — PrimeReact FAB, bottom-right, rounded, with accessible
    // focus ring. Translation namespace `bugReporter` (new in Task 3).
    return (
      <Button
        type="button"
        icon="pi pi-comment"
        label={tBugReporter('fabLabel')}
        aria-label={tBugReporter('fabAriaLabel')}
        onClick={bot.open}
        className="!fixed !bottom-4 !right-4 !z-50 !rounded-full !shadow-lg focus:!ring-2 focus:!ring-blue-400 focus:!ring-offset-2"
      />
    );
  }

  return (
    <>
      {/* Panel */}
      <div className="fixed right-4 bottom-4 z-40 w-96 bg-white rounded-2xl shadow-2xl border border-gray-200 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 flex-shrink-0">
          <span className="font-semibold text-sm text-gray-800">
            {bot.state.step === 'done' ? t('reportSent') : t('openButton')}
          </span>
          <button
            type="button"
            onClick={bot.close}
            className="text-gray-400 hover:text-gray-600 text-lg"
            aria-label={t('closeLabel')}
          >
            ×
          </button>
        </div>

        {/* Step indicator */}
        {!['done', 'error', 'submitting'].includes(bot.state.step) && (
          <div className="flex gap-1 px-5 py-2 flex-shrink-0">
            {['describe', 'clarifying', 'review'].map((s, i) => (
              <div
                key={s}
                className={`flex-1 h-1 rounded-full ${
                  ['describe', 'clarifying', 'screenshot', 'video', 'review'].indexOf(bot.state.step) >= i
                    ? 'bg-blue-500'
                    : 'bg-gray-200'
                }`}
              />
            ))}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          {/* Step: describe */}
          {bot.state.step === 'describe' && (
            <div className="space-y-3">
              <label className="block text-sm font-medium text-gray-700">
                {t('describeLabel')}
              </label>
              <textarea
                value={bot.state.description}
                onChange={(e) => bot.setDescription(e.target.value)}
                rows={4}
                placeholder={t('describePlaceholder')}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
              />
              <p className="text-xs text-gray-400">
                {t('describeHint')}
              </p>
            </div>
          )}

          {/* Step: clarifying */}
          {bot.state.step === 'clarifying' && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">{t('clarifyIntro')}</p>
              {bot.state.questions.map((q, i) => (
                <div key={i} className="space-y-1.5">
                  <label className="block text-sm font-medium text-gray-700">{q}</label>
                  <textarea
                    value={bot.state.answers[i]?.answer ?? ''}
                    onChange={(e) => bot.setAnswer(i, e.target.value)}
                    rows={2}
                    className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                    placeholder={t('answerPlaceholder')}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Step: review */}
          {bot.state.step === 'review' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-gray-500 uppercase">{t('descriptionLabel')}</p>
                <p className="text-sm text-gray-700">{bot.state.description}</p>
              </div>

              {bot.state.answers.filter((a) => a.answer.trim()).length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-gray-500 uppercase">{t('additionalDetails')}</p>
                  {bot.state.answers.filter((a) => a.answer.trim()).map((a, i) => (
                    <div key={i}>
                      <p className="text-xs text-gray-500 italic">{a.question}</p>
                      <p className="text-sm text-gray-700">{a.answer}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                {bot.state.annotatedBlob || bot.state.screenshotBlob
                  ? <span className="text-xs text-green-600">{t('screenshotAttached')}</span>
                  : <span className="text-xs text-gray-400">{t('noScreenshot')}</span>}
                {bot.state.videoBlob
                  ? <span className="text-xs text-green-600 ml-2">{t('videoAttached')}</span>
                  : null}
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">{t('severityLabel')}</label>
                <div className="space-y-1">
                  {(['low', 'medium', 'high'] as Severity[]).map((s) => (
                    <label key={s} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="severity"
                        value={s}
                        checked={severity === s}
                        onChange={() => setSeverity(s)}
                        className="accent-blue-600"
                      />
                      <span className="text-sm text-gray-700">{t(`severity.${s}`)}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step: submitting */}
          {bot.state.step === 'submitting' && (
            <div className="flex flex-col items-center gap-3 py-8">
              <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" />
              <p className="text-sm text-gray-600">{t('submitting')}</p>
            </div>
          )}

          {/* Step: done */}
          {bot.state.step === 'done' && (
            <div className="flex flex-col items-center gap-4 py-8">
              <div className="text-4xl">✅</div>
              <p className="text-sm text-gray-700 text-center">
                {t('doneMessage')}
              </p>
              {bot.state.jobId && (
                <p className="text-xs text-gray-400">{t('reference', { ref: bot.state.jobId.slice(0, 8) })}</p>
              )}
            </div>
          )}

          {/* Step: error */}
          {bot.state.step === 'error' && (
            <div className="flex flex-col items-center gap-4 py-6">
              <div className="text-4xl">⚠️</div>
              <p className="text-sm text-red-600 text-center">
                {bot.state.error === 'payload_too_large'
                  ? t('errorTooLarge')
                  : t('errorGeneric')}
              </p>
              <button
                type="button"
                onClick={() => bot.nextStep()}
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                {t('backToReview')}
              </button>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex justify-end gap-3 px-5 py-3 border-t border-gray-100 flex-shrink-0">
          {bot.state.step === 'describe' && (
            <button
              type="button"
              onClick={() => void handleDescribeNext()}
              disabled={bot.state.description.trim().length < 3}
              className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t('next')}
            </button>
          )}

          {bot.state.step === 'clarifying' && (
            <button
              type="button"
              onClick={() => void handleClarifyNext()}
              disabled={capturing}
              className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {capturing ? t('capturing') : t('nextArrow')}
            </button>
          )}

          {bot.state.step === 'review' && (
            <button
              type="button"
              onClick={() => void bot.submit(severity)}
              className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              {t('submit')}
            </button>
          )}

          {bot.state.step === 'done' && (
            <button
              type="button"
              onClick={bot.close}
              className="px-4 py-2 text-sm rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
            >
              {t('close')}
            </button>
          )}
        </div>
      </div>

      {/* Media modal */}
      {showMedia && (
        <BugMediaModal
          screenshotBlob={bot.state.screenshotBlob}
          capture={capture}
          onAnnotated={bot.setAnnotatedBlob}
          onSkipScreenshot={() => bot.setScreenshotBlob(null)}
          onVideoSaved={bot.setVideoBlob}
          onSkipVideo={() => {}}
          onDone={handleMediaDone}
        />
      )}
    </>
  );
}
