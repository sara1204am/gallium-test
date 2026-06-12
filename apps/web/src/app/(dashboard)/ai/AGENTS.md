# AI module (deep-link stub)

Thin stub. There is no standalone AI page — the Global AI Assistant is a floating
widget. `/ai` exists only as a consolidated deep-link that opens the assistant.

## Layout

```
ai/
└── page.tsx   Client component: on mount calls
                useAssistantStore().openPanel({ expanded: true }) then
                router.replace('/'). Renders null.
```

## Notes

- The real assistant lives in `components/ai/assistant/` (store at
  `components/ai/assistant/store.ts`); document that module there, not here.
- No DB models, services, repositories, or API endpoints owned by this route.
- No i18n namespace (renders nothing).
- Do not grow this into a page — the standalone page + sidebar/topbar entries
  were intentionally replaced by the widget.
