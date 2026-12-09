---
paths:
  - "internal/google/**"
  - "internal/httpapi/google*.go"
  - "web/src/google/**"
  - "web/src/lib/google*.ts"
  - "web/src/lib/driveFolder.ts"
---

# Google Calendar and Drive

## Decisions

- **Google Calendar.** Add-to-calendar with the promemoria PDF attached by default (Drive `drive.file`). OAuth client configured from the UI, stored encrypted. Sign-in on demand (2026-11-22): the owner wanted the fileworld-style button that just opens Google login when needed, so the redirect connect flow became the Google Identity Services popup code flow (code posted to the backend, refresh token stored as before); the one-time Cloud project setup cannot be avoided because the public repo cannot ship a client. Event: 1 h duration (CUP gives none), reminders 1 day and 1 hour, deduplicated on re-add, recreated if the user deleted it, orphan Drive PDF removed if the event insert fails. An existing event is linked, not re-offered: the dialog looks it up on open and offers "Rigenera" (update in place, old promemoria deleted). Default guests (owner's choice, 2026-11-22): added silently (`sendUpdates=none`, no invitation emails) and given read-only access to the promemoria PDF without Google's share email.
