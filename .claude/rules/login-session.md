---
paths:
  - "internal/login/**"
  - "internal/loginflow/**"
  - "internal/session/**"
  - "internal/vault/**"
  - "internal/viewer/**"
  - "deploy/supervisord.conf"
  - "web/src/session/**"
  - "web/src/components/LoginViewer.tsx"
  - "web/src/components/viewer/**"
  - "web/src/views/LinkView.tsx"
---

# Login and session storage

## Decisions

- **Login, three iterations.** Playwright window on the host → bookmarklet (judged unusable, still reachable at `/#/collega`) → remote browser in the container: Xvnc + matchbox + websockify + Playwright Chromium under supervisord, proxied at `/viewer/`, shown in the app's own noVNC viewer with a clipboard paste button and a "Testo da inviare al browser" field for phones. Kept despite its limits (no own browser session, no saved passwords, SPID QR not scannable from the same phone: use the PosteID push instead).
- **Session storage.** GNOME Keyring → encrypted file → Postgres `secrets` table. The keyring was dropped because the container has none. Stored: renewal tokens, CF, tessera, "captcha done" flag, session start time. Silent re-login runs every minute for expired sessions (at most once per 10 min per portal) and only works while the SSO cookie in the browser profile is valid; CUP dates still need the Gestione captcha again.

## Open items

- **Chromium runs with the sandbox off in the container** (Playwright default), mitigated only by read-only rootfs, no capabilities and 127.0.0.1 binding. Enable it (custom seccomp profile) before any LAN or Pi exposure. The browser profile (portal cookies) is not encrypted.
