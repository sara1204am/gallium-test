'use client';

import type { AssistantMessage } from './types';
import { fmtTime, renderRich } from './richText';
import { TypingIndicator } from './TypingIndicator';

export function MessageBubble({ msg }: { msg: AssistantMessage }) {
  const isUser = msg.role === 'user';
  const showTyping = !isUser && msg.streaming && !msg.content;
  return (
    <div className={`ai-row ${isUser ? 'is-user' : 'is-assistant'}`}>
      {!isUser && (
        <div className="ai-avatar" aria-hidden="true">
          <i className="pi pi-sparkles" />
        </div>
      )}
      <div className="ai-bubble-wrap">
        <div
          className={`ai-bubble ${isUser ? 'is-user' : 'is-assistant'}`}
          aria-live={!isUser && msg.streaming ? 'polite' : undefined}
        >
          {showTyping ? (
            <TypingIndicator />
          ) : (
            <>
              {renderRich(msg.content)}
              {!isUser && msg.streaming && <span className="ai-caret" aria-hidden="true" />}
            </>
          )}
        </div>
        {!msg.streaming && <span className="ai-ts">{fmtTime(msg.ts)}</span>}
      </div>
    </div>
  );
}
