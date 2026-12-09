---
paths:
  - "web/**"
  - "internal/webui/**"
---

# Frontend

## Rules

- Frontend package manager is npm (`package-lock.json` tracked). Dependencies are exact pins. TypeScript is held at 5.9.3 because openapi-typescript and typescript-eslint do not support 7 yet.
- Mantine overlays (Modal, Drawer) mount only while open (`{open ? <X opened /> : null}`). All Mantine portals share one DOM node (`reuseTargetNode: true`), so an always-mounted overlay inserts its wrapper at page load and, once opened, renders behind overlays opened later at the same z-index and cannot be edited. Tests use `MantineProvider env="test"`, which disables portals, so stacking can only be tested with a plain `MantineProvider` (see the stacking test in `GoogleProvider.test.tsx`).
- pdf.js methods need their object: `task.cancel` stored detached threw on close and React unmounted the whole app (blank page). There is no error boundary yet.

## Decisions

- **UI.** Task-oriented, not a portal clone. Italian labels. Mantine 9 + mantine-datatable (adopted after hand-rolled CSS misaligned icons). Full-width sortable tables, default sort prescription date newest first; one row per prescription with its appointment ("Visite ed esami"), "Farmaci" on its own page, separate "Referti" page. Icon actions with tooltips, NRE text is the copy button, status filter as checkboxes in the Stato header, row click opens the details as a right-side drawer (2026-11-22: the centered modal with stacked sections was too tall and unreadable) with a sticky header (title, status, key facts, main actions) and tabs with counts, lists capped at 5 with "Mostra altri N", delete separated at the bottom of Modifica, place reduced to a map icon, status notes as info icon with tooltip, PDFs (ricetta, promemoria) in an in-app pdf.js modal, expired prescriptions hidden unless asked. Header and sidebar navy (`#1b2a41`), page and tables neutral grey; the owner rejected both an all-blue and an all-grey version. Light/dark follow the system.
