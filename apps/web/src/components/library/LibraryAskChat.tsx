'use client';

import { useState, useRef, useEffect } from 'react';
import { type LibraryItem, askLibraryItemStream } from '@/lib/api/library';

type Message = {
  role: 'user' | 'assistant';
  content: string;
};

export function LibraryAskChat({ item }: { item: LibraryItem }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (content: string) => {
    if (!content.trim() || isStreaming) return;

    const newMessages: Message[] = [...messages, { role: 'user', content }];
    setMessages(newMessages);
    setInput('');
    setIsStreaming(true);

    // Placeholder for assistant message
    setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

    try {
      const res = await askLibraryItemStream(item.id, newMessages);
      
      if (!res.ok) {
        throw new Error('Failed to fetch from stream');
      }

      if (res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let done = false;
        let assistantContent = '';

        while (!done) {
          const { value, done: doneReading } = await reader.read();
          done = doneReading;
          if (value) {
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');
            for (const line of lines) {
              if (line.startsWith('data: ')) {
                const data = line.slice('data: '.length).trim();
                if (data === '[DONE]') break;
                if (data) {
                  try {
                    const parsed = JSON.parse(data);
                    if (parsed.text) {
                      assistantContent += parsed.text;
                      setMessages((prev) => {
                        const next = [...prev];
                        const last = next[next.length - 1];
                        if (last) {
                          last.content = assistantContent;
                        }
                        return next;
                      });
                    }
                  } catch (e) {
                    // Ignore parse error on chunk boundaries
                  }
                }
              }
            }
          }
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last) {
          last.content = 'Error connecting to the AI. Please try again.';
        }
        return next;
      });
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="flex flex-col h-[500px] bg-[var(--lib-bg)] rounded-b-[var(--lib-radius-xl)] overflow-hidden">
      <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-[var(--lib-fg-muted)]">
            <div className="w-16 h-16 bg-[var(--lib-surface)] rounded-full flex items-center justify-center mb-4 shadow-[var(--lib-shadow)] text-3xl">
              <i className="pi pi-sparkles text-[var(--lib-accent)]" />
            </div>
            <p className="font-medium text-[var(--lib-fg)] mb-1">Ask anything about this document</p>
            <p className="text-sm mb-6 max-w-xs">I can summarize content, extract key points, or answer specific questions.</p>
            <div className="flex flex-col gap-2 w-full max-w-xs">
              <button
                type="button"
                onClick={() => handleSend('Summarize the key findings')}
                className="px-4 py-2 text-sm bg-[var(--lib-surface)] text-[var(--lib-fg)] rounded-[var(--lib-radius-lg)] hover:border-[var(--lib-accent)] border border-[var(--lib-border)] transition-colors text-left shadow-[var(--lib-shadow)] flex items-center gap-2"
              >
                <i className="pi pi-align-left text-[var(--lib-accent)]" /> Summarize key findings
              </button>
              <button
                type="button"
                onClick={() => handleSend('What are the action items?')}
                className="px-4 py-2 text-sm bg-[var(--lib-surface)] text-[var(--lib-fg)] rounded-[var(--lib-radius-lg)] hover:border-[var(--lib-accent)] border border-[var(--lib-border)] transition-colors text-left shadow-[var(--lib-shadow)] flex items-center gap-2"
              >
                <i className="pi pi-check-square text-emerald-500" /> What are the action items?
              </button>
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-full bg-[var(--lib-accent-surf)] flex items-center justify-center shrink-0 shadow-[var(--lib-shadow)] border border-[var(--lib-accent-border)]">
                  <i className="pi pi-sparkles text-[var(--lib-accent)] text-sm" />
                </div>
              )}

              <div
                className={`max-w-[85%] px-4 py-3 text-sm shadow-[var(--lib-shadow)] ${
                  msg.role === 'user'
                    ? 'bg-[var(--lib-accent)] text-[var(--color-primary-fg)] rounded-2xl rounded-tr-sm'
                    : 'bg-[var(--lib-surface)] text-[var(--lib-fg)] rounded-2xl rounded-tl-sm border border-[var(--lib-border)]'
                }`}
              >
                {msg.content ? (
                  <div className="prose prose-sm dark:prose-invert max-w-none prose-p:leading-relaxed prose-pre:bg-gray-900 prose-pre:text-gray-100">
                    {msg.content}
                  </div>
                ) : (
                  msg.role === 'assistant' && isStreaming && (
                    <div className="flex space-x-1 items-center h-5">
                      <div className="w-2 h-2 bg-[var(--lib-accent)] rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                      <div className="w-2 h-2 bg-[var(--lib-accent)] rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                      <div className="w-2 h-2 bg-[var(--lib-accent)] rounded-full animate-bounce"></div>
                    </div>
                  )
                )}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="p-4 bg-[var(--lib-surface)] border-t border-[var(--lib-border)]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input);
          }}
          className="relative flex items-center"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isStreaming}
            placeholder="Ask a question..."
            className="w-full rounded-full border border-[var(--lib-border)] bg-[var(--lib-surface-2)] text-[var(--lib-fg)] pl-4 pr-12 py-3 text-sm focus:border-[var(--lib-accent)] focus:ring-1 focus:ring-[var(--lib-accent)] transition-shadow outline-none shadow-[var(--lib-shadow)] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!input.trim() || isStreaming}
            className="absolute right-1.5 w-9 h-9 rounded-full bg-[var(--lib-accent)] flex items-center justify-center text-[var(--color-primary-fg)] hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[var(--lib-accent)] disabled:opacity-50 transition-all disabled:bg-[var(--lib-border)]"
            aria-label="Send message"
          >
            <i className={`pi ${isStreaming ? 'pi-spin pi-spinner' : 'pi-send'} text-sm -ml-0.5 mt-0.5`} />
          </button>
        </form>
        <p className="text-center text-[10px] text-[var(--lib-fg-subtle)] mt-2">
          AI can make mistakes. Verify important information.
        </p>
      </div>
    </div>
  );
}
