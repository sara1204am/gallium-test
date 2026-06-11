# scripts/scaffold

Mechanical code generators driven by the `.claude/skills/new-composite-module` skill.

## `clone-composite-module.mjs`

Clones the **beneficiaries** module into a new parent entity and generates a 1-N
child entity (the "students that have familiares" shape). It does only the
deterministic half — file-tree clone + child file generation. The skill performs
the non-find/replace wiring afterwards (Prisma models + migration, nav, i18n,
Casbin seed, registering the child tab in the detail page).

```bash
pnpm scaffold:composite --spec /tmp/students.json --dry-run   # preview
pnpm scaffold:composite --spec /tmp/students.json             # write
```

Flags: `--dry-run`, `--force` (overwrite existing), `--skip-tests` (don't clone
`*.test.ts(x)` from the parent tree).

### spec.json

```jsonc
{
  "parent": {
    "Name": "Student",      // PascalCase singular
    "name": "student",      // camelCase singular
    "plural": "students",   // lowercase plural (route + i18n namespace)
    "Plural": "Students"    // optional; defaults to Name + "s"
  },
  "child": {
    "Name": "FamilyMember",          // PascalCase singular
    "name": "familyMember",          // camelCase singular
    "plural": "familyMembers",       // camelCase plural (service fn names)
    "model": "student_family_member",// Prisma model id (snake_case)
    "kebab": "family-members",       // URL segment under /[id]/
    "idParam": "familyMemberId",     // route param for the child id
    "i18n": "students.familyMembers",// translation namespace for the tab
    "icon": "pi pi-id-card",         // optional PrimeIcons class for the tab (default: pi pi-bookmark)
    "fields": [
      { "name": "firstName", "column": "first_name", "type": "string", "zod": "z.string().min(1).max(255)", "required": true, "primary": true },
      { "name": "lastName",  "column": "last_name",  "type": "string", "zod": "z.string().max(255)", "secondary": true },
      { "name": "relation",  "column": "relation",   "type": "string", "zod": "z.string().max(60)" }
    ]
  }
}
```

Field `type` ∈ `string | number | float | boolean | Date | json`. `primary` /
`secondary` pick which fields render as the row title / subtitle in the child tab.
`zod` is the validator used verbatim in create/update schemas (defaults to
`z.string()`).
