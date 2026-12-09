---
paths:
  - "web/**"
  - "internal/webui/**"
---

# Frontend

## Rules

- Frontend package manager is npm (`package-lock.json` tracked). Dependencies are exact pins. TypeScript is held at 5.9.3 because the peer range of openapi-typescript is `^5.x` and that of typescript-eslint is `<6.1.0`.
- Overlays (Modal, Drawer) mount only while open (`{open ? <X opened /> : null}`), never always-mounted, so they stack in opening order. The stacking test is in `web/src/google/GoogleProvider.test.tsx` and needs a plain `MantineProvider`.
- No error boundary exists yet: an exception thrown while rendering unmounts the whole app (blank page).

## Decisions

- **UI.** Task-oriented, not a portal clone. Italian labels. Mantine 9 + mantine-datatable (adopted after hand-rolled CSS misaligned icons). Full-width sortable tables, default sort prescription date newest first; one row per prescription with its appointment ("Visite ed esami"), "Farmaci" on its own page, separate "Referti" page. Icon actions with tooltips, NRE text is the copy button, status filter as checkboxes in the Stato header, row click opens the details as a right-side drawer (2026-11-22: the centered modal with stacked sections was too tall and unreadable) with a sticky header (title, status, key facts, main actions) and tabs with counts, lists capped at 5 with "Mostra altri N", delete separated at the bottom of Modifica, place reduced to a map icon, status notes as info icon with tooltip, PDFs (ricetta, promemoria) in an in-app pdf.js modal, expired prescriptions hidden unless asked. Header and sidebar navy (`#1b2a41`), page and tables neutral grey; the owner rejected both an all-blue and an all-grey version. Light/dark follow the system.

## Open items

- Prenota / Sposta buttons: copy the NRE, open the logged-in CUP page (`#/prenotazione`, `#/gestione-prenotazioni`), refresh on close. Agreed, not built: only "Prenota sul CUP" exists (`BookAction`), a plain link to the CUP home page; there is no Sposta button.
