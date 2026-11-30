# Playbook data format

The Playbook page (`/playbook`) is a read-only quick reference for the
stake presidency and high council: who owns what. The data is maintained
**outside the app** as one structured document, and changes are made by
editing that document (typically by asking an assistant to make the
change), not through an editor in the app.

> **Status:** trial. Only demo mode has data
> (`src/app/core/demo/demo-playbook.ts`, all names invented). Where the
> real stake's playbook will live hasn't been decided. Do **not** commit
> real names, assignments or review notes to this repository - it is
> public.

Types: `src/app/models/playbook.ts`. Helpers and validation:
`src/app/core/playbook.ts`. Google Doc export:
`src/app/core/playbook-export.ts`.

## Shape

```jsonc
{
  "updatedAt": "2026-11-30",
  "leaders": [ /* calling seats */ ],
  "responsibilities": [ /* who owns what */ ],
  "units": [ /* presidency member + high councilor per unit */ ]
}
```

### Leaders - calling seats, not people

```jsonc
{ "id": "c1", "calling": "Stake Presidency First Counselor", "name": "Okafor",
  "label": "1st Counselor", "group": "presidency" }
{ "id": "hc-lee", "calling": "Stake High Councilor", "name": "Lee",
  "label": "High Councilor", "group": "high_council", "homeUnit": "193534" }
```

- `group`: `presidency` | `office` | `high_council` | `organization`.
- `calling` uses the titles in `src/app/core/callings-vocabulary.ts`.
- When someone is released, change `name` on their seat (empty string =
  vacant). Every responsibility and unit follows automatically.
- High councilors share one calling, so each has their own seat id.
  Keep a seat's id when its holder changes.

### Responsibilities

```jsonc
{
  "id": "prospective-elders",
  "category": "Portfolio",
  "title": "Prospective elders",
  "status": "agreed",
  "notes": "All three presidency members execute with bishops and EQ presidencies.",
  "handbook": "",
  "assignments": [
    { "leaderId": "pres", "involvement": "executes" },
    { "leaderId": "c1", "involvement": "executes" },
    { "leaderId": "c2", "involvement": "executes" },
    { "leaderId": "es", "involvement": "logistics", "note": "schedules and coordinates follow-up" },
    { "leaderId": "clerk", "involvement": "logistics", "note": "tracks progress" }
  ]
}
```

`involvement` and the role group it is shown under:

| involvement | role group |
|---|---|
| `presides`, `lead` | Oversight |
| `executes` | Execution |
| `participates`, `support` | Support |
| `coordinates`, `logistics` | Logistics |
| `tbd` | To be decided (flags the item for review) |

- **Shared** is not stored. It is shown when two or more presidency
  members have `presides`, `lead` or `executes`.
- A high councilor's **primary portfolio** is any responsibility where
  they `executes` (or `lead`); `support` puts it under "Also supports".
- Delegation to stake organizations: give the organization leader
  `executes` (e.g. Stake Relief Society President on "Relief Society").
- `status`: `agreed` | `source` (carried over, not re-confirmed) |
  `review` (open question). Notes on `review` items are left out of the
  "Copy for Google Doc" export.
- Categories display in the order they first appear.

### Units

```jsonc
{ "unit": "193534", "presidencyLeaderId": "pres", "highCouncilorId": "hc-lee", "status": "source" }
{ "unit": "Spanish groups", "presidencyLeaderId": "pres", "highCouncilorId": "hc-holt", "status": "agreed" }
```

`unit` is a Church unit number from `src/app/core/units.ts`, or a free
label for a group that isn't a unit. A unit with no high councilor (or
`status: "review"`) is flagged for review.

## Validation

The page lists structural problems at the top (unknown leader ids,
duplicate ids, empty titles) rather than rendering "Unknown". The same
check is `validatePlaybook()`, run against the demo data in
`tests/playbook.test.ts`.
