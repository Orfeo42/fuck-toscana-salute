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

## Verified facts

- Google popup sign-in and Calendar add work end to end with real Google (2026-11-22): `http://127.0.0.1:8800` is accepted as an Authorized JavaScript origin and the code exchange with the page origin as redirect URI works. Testing-mode consent requires the account in Audience → Test users (403 `access_denied` otherwise). Over WireGuard from the phone the origin is a private IP, which Google rejects: normal upload only there.

## Open items

- Drive import through the Picker is not tried live.
- Cosmetic: Drive download errors go through `google.classify` and carry its "add event" prefix.
