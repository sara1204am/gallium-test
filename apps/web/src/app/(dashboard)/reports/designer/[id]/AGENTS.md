# Report Designer (canvas authoring)

Figma/Tableau-style visual editor for a `report_template_v2`. This is the
*authoring* surface — distinct from the staff *runner* documented in the parent
`reports/AGENTS.md`.

## Layout

```
designer/[id]/
└── page.tsx   RSC. ACL-gates on report:template:write (publish needs
                report:template:publish), loads the template + its published
                snapshot, and renders <DesignerWorkspace>. Hosts the
                'use server' actions: saveCanvas / publishTemplate /
                unpublishTemplate.
```

`id === 'new'` auto-creates a draft template and redirects to its real id.
`?setup=datasources` shows the post-create datasource-setup notice.

The UI tree lives in `@/components/reports/designer/*` (`DesignerWorkspace` and
children); the canvas model is `CanvasState` from `@ga10/shared`.

## Draft vs published (must)

End users render the **published `report_template_v2_version` snapshot**, never
the live draft. The workspace compares the draft against `publishedVersion` to
surface the "Publish changes" state.

- `saveCanvas` persists the draft and **derives**, never trusts the client for:
  `requiresInteractiveSignature` (from `hasSignatureField(state)`) and
  `parameters` (from each datasource's declared params via
  `effectiveTemplateParameters`).
- `publishTemplate` snapshots the draft into a new integer version (v1, v2…) via
  `@/server/reports/publish-template` and repoints `publishedVersionId`. Shared
  with the templates-list PATCH — keep the two call sites in sync.

## Conventions

- Full-height flex layout (the canvas owns the viewport); no page chrome/header.
- i18n via `getTranslations` (server) — designer chrome under `reports.*`,
  setup notice under `reports.marketplace`.
- Server actions only mutate through the derive-on-save path above — do not add
  client-trusted writes of `parameters` or signature flags.
