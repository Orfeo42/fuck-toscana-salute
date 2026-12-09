# CLAUDE.md

Local-only dashboard over the Regione Toscana health portals (CUP 2.0, FSE, ZeroCode). Design, endpoints, storage and cache TTLs live in [docs/spec.md](docs/spec.md); redacted API shapes in [docs/api-skeleton.json](docs/api-skeleton.json); run and Google setup in [README.md](README.md). This file holds what those do not: decisions, refusals, workflow rules and verified gotchas. Keep the spec corrected when a finding changes it.

The repo name is the owner's choice. Keep it.

## Hard rules

- **The GitHub remote is PUBLIC.** Before every push, scan the diff for a real codice fiscale, tessera number, NRE, CUP booking number, PIN, token, cookie, client secret, person name or address. Tests, fixtures, docs and commit messages use fake data only.
- **Never show health data in chat or context.** Inspect upstream APIs structure-only: blank values in-page or by script, keep allowlisted field names, report only counts and status codes. Never read a raw HAR file; reduce it to structure with a script first, then delete it. Never repeat identifiers that appear in screenshots or pasted text.
- **No CAPTCHA bypass.** Never solve or automate the reCAPTCHA, never hide or spoof the automation flag to evade bot detection. The user solves it in the login browser.
- **No credential handling.** Never auto-type the codice fiscale or tessera into portal forms (government IDs). Allowed: browser/password-manager autofill inside the login profile, or a copy button next to the value. Note for autofill: the CUP form fields have only `id="codiceFiscale"` and `id="numbersTeam"`, no `name`.
- **No booking writes.** `setRiserva`, `setPrenota`, `setRilascia`, `setSpostaAppuntamento`, `verificaDisdetta`, `DELETE /disdetta` are never called. Booking and moving go through the official CUP flow (decision: buttons that open the logged-in CUP page).
- **Never call `GET {cupBe}/getPrescrizioneElettronica` automatically or in bulk**: it performs the "presa in carico" on the national prescription system. The verdict uses the read-only `getPrescrizioneElettronicaSecured`.
- **Referti are read-only.** Never call the FSE endpoints that mark a report as read or hide it ("oscura").
- Health-document identifiers travel in POST bodies, never in URL paths or query strings. Upstream errors and logs never carry response bodies, tokens or query strings; log error type and response field names only.

## Workflow

- Commit and push after each completed step (owner's standing request for this repo), after the PII scan above. No Claude attribution in commits.
- Plan in the main thread; freeze shared contracts first (huma OpenAPI, generated TS types, shared type aliases, compiling stubs), then run implementers in parallel. Only one agent regenerates the API contract.
- After any API change: `just openapi` then `just web-gen` (`web/openapi.json` → `web/src/api/schema.d.ts`, openapi-typescript + openapi-fetch).
- Scoped checks: `just test ./internal/<pkg>/...`, `just lint ./internal/<pkg>/...`, `just web-test`, `just web-lint`, `npm --prefix web run typecheck`, `just web-build`. Build output is ground truth, IDE diagnostics went stale here.
- Verify live through the app's own API on the running container, structure-only. Say so explicitly when a page was not opened in a real browser.
- The deployed instance runs on the cluster; `just up` / `just down` / `just logs` run a local instance on `http://127.0.0.1:8800`. Do not stop it as a diagnostic step.

## Decisions and their reasons

- **Correct status, not hedges.** The owner rejected "Da verificare" as a default answer. Booking truth comes from the CUP appointment lookup plus the daily per-NRE CUP verdict; "Da verificare" stays only for genuine upstream errors.

## Rejected, do not re-propose

- Browser extension for login (the app must stay independent, nothing installed anywhere).
- Iframe or modal login: auth, CUP and FSE send `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'`. A header-stripping proxy is refused (removes protection, routes SPID credentials through the app, reCAPTCHA is domain-bound).
- Evading reCAPTCHA detection, auto-typing CF/tessera (see Hard rules).
- In-memory speed-up tricks for the ~5 s lookups (superseded by the DB cache). Mobile-app traffic interception, Gmail confirmation parsing, official API access requests: offered, not chosen.
- A hand-written "Prenotata fuori dal CUP regionale" status: it came from a bug (truncated 500 body, see spec) and was removed.

## Open items (as of 2026-11-11, HEAD 67d2cf1)

- Error verdicts are cached 24 h like successful ones, pinning a transient error all day: cache errors 1 h. The row "Aggiorna" button is the manual retry.
- **Chromium runs with the sandbox off in the container** (Playwright default), mitigated only by read-only rootfs, no capabilities and 127.0.0.1 binding. Enable it (custom seccomp profile) before any LAN or Pi exposure. The browser profile (portal cookies) is not encrypted.
- Not tried live: Referti page in a browser and a referto PDF download, Google Calendar/Drive against real Google, silent re-login, ZeroCode with a real session.
- Lock test: whether the verdict call locks a bookable prescription (three probes showed no FSE status change; assumed non-locking).
- Captcha-skip test: whether `/prescrizione` works with the saved tessera after a CUP login without the Gestione step. If yes, the Gestione step could be dropped.
- Link referti to visit rows by date + provider against saved appointments.
- Prenota / Sposta buttons: copy NRE, open the logged-in CUP page (`#/prenotazione`, `#/gestione-prenotazioni`), refresh on close. Agreed, not built.
- Cosmetic: some session times shown in UTC instead of local time.
- Google popup sign-in and Calendar add work end to end with real Google (2026-11-22): `http://127.0.0.1:8800` is accepted as an Authorized JavaScript origin and the code exchange with the page origin as redirect URI works. Testing-mode consent requires the account in Audience → Test users (403 `access_denied` otherwise). Drive import through the Picker still not tried live. Over WireGuard from the phone the origin is a private IP, which Google rejects: normal upload only there.
- Cosmetic: Drive download errors go through `google.classify` and carry its "add event" prefix.
- Ricetta and promemoria PDFs are fetched with the document reference in the query string (`/api/documents/prescription?ref=`, `/api/documents/booking?id=`), against the hard rule above; move them to POST bodies with blob URLs like the referti.
- Document text of uploaded referti (future): add a column to `local_reports`.

## Rules by area

Each file under `.claude/rules/` loads by itself when a file matching its paths is read or edited; before creating a NEW file in an area not touched yet in the session, read the matching rule file first.

| Rule file | Loads for | Covers |
| --- | --- | --- |
| `.claude/rules/go.md` | `**/*.go`, `go.mod` … | Go module and shutdown gotchas |
| `.claude/rules/web.md` | `web/**`, `internal/webui/**` … | Frontend tooling, Mantine overlays, pdf.js, UI decisions |
| `.claude/rules/deploy.md` | `deploy/**`, `.github/**`, `Dockerfile` … | Chart contract with the cluster repo, deployment and CI |
| `.claude/rules/google.md` | `internal/google/**`, `internal/httpapi/google*.go`, `web/src/google/**` … | Google Calendar and Drive decisions |
| `.claude/rules/views-data.md` | `internal/cache/**`, `internal/store/**`, `internal/localrecords/**` … | Cache, local records, backend view model |
| `.claude/rules/login-session.md` | `internal/login/**`, `internal/loginflow/**`, `internal/session/**` … | Remote-browser login and session storage |
| `.claude/rules/upstream.md` | `internal/cup/**`, `internal/fse/**`, `internal/keycloak/**` … | Verified upstream portal facts |
