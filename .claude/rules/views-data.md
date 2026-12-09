---
paths:
  - "internal/cache/**"
  - "internal/store/**"
  - "internal/localrecords/**"
  - "internal/*view/**"
  - "internal/httpapi/**"
  - "internal/refresh/**"
  - "internal/reports/**"
  - "web/src/views/**"
---

# Data, cache and view model

## Decisions

- **Responses are stored in encrypted Postgres (2026-11-11).** The cache lives in its own compose service (see spec, "Data storage"); do not go back to live calls only. Reasons: per-NRE lookups take ~5 s each and no list API exists, and the owner wants the response history to analyse the upstream shapes and find a simpler source of booking truth.
- **Local referti, links, local status (2026-11-21).** Uploaded referti (PDF/JPEG/PNG, from file or Google Drive via the Picker) are referti like the remote ones: same read endpoints, `origin` only drives an icon. Visite and referti can be linked by hand. A visita can carry a local status that replaces the remote one in the API (`overridden` flag, one status shown, "manual" icon); the backend keeps both and only logs how many differ. Manual statuses are the FSE codes only; Scaduta, Gestita altrove, Da verificare stay derived. Uploading a referto from a visita links it and sets Erogata. Drive import uses the Picker to keep the narrow `drive.file` scope (no `drive.readonly`). Details in the spec.
- **Backend view model (2026-11-22).** Owner rule: all business logic lives in the backend, the frontend only renders. Visite, Referti and Farmaci come from `POST /api/{visits,reports,drugs}/query` and `/row` (status derivation, search, filters, sort, paging 25/50/100 default 50, counts, labels, maps and calendar fields, Italian date texts), reading only the DB cache; stale data kicks the background refresher and the page polls every 3 s while `refreshing`. "Aggiorna" posts `/api/refresh/start` (bulk lane; per-NRE refreshes run at once in a second lane, up to 5 concurrent CUP calls accepted). A manual status replaces only the status, the CUP appointment still shows and sorts. Status sort follows the filter order. Unknown FSE codes are grouped as "Altro stato". Details in the spec, "Views and refresh".

## Open items

- Error verdicts are cached 24 h like successful ones (`verdictsTTL` in `internal/cache/cache.go`; every verdict reason, including `other`, is stored), pinning a transient error all day: cache errors 1 h. The row "Aggiorna" button is the manual retry.
- Link remote referti to visit rows automatically by date + provider against saved appointments. Only manual linking exists (`/api/reports/visit-options`).
- Document text of uploaded referti (future): add a column to `local_reports`.
