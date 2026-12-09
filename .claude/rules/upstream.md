---
paths:
  - "internal/cup/**"
  - "internal/fse/**"
  - "internal/keycloak/**"
  - "internal/upstream/**"
  - "internal/referti/**"
  - "internal/login/**"
  - "internal/session/**"
  - "docs/**"
---

# Upstream portals

## Verified upstream facts not in the spec

- Tokens: access 5 min, refresh 30 min (`refresh_expires_in 1800`). Backend refresh works, but renewing may invalidate the page's own token. SSO max lifetime still unmeasured; session start and age are logged on each renewal to measure it.
- The Keycloak auth URL can be opened directly (`.../realms/rt/protocol/openid-connect/auth?response_type=code&client_id=<client>&redirect_uri=<portal>&scope=default`) and shows the SPID/CIE choice. After login Keycloak always returns to the portal home (fixed redirect URI, `#/...` cannot be one); the app then navigates to `#/gestione-prenotazioni` itself.
- With a persistent browser profile the Regione SSO cookie may make the second portal login silent; plan for two logins anyway.
- No appointment-list API exists anywhere: FSE `#/timeline` and `#/schede` show only past events, FSE "Diario appuntamenti" is manual, ZeroCode "Prenotazioni" is an admin stats page, `SelfAccettazione/ListaAppuntamenti` returned nothing for all active authorities even with appointments within 7 days. Per-NRE lookup is the only path.
- CUP verdict (`getPrescrizioneElettronicaSecured`) replies seen: SUCCESS with procedures (bookable; contains a `paziente` block, stored without it), ERROR "già completamente gestita tramite prenotazioni o accettazioni" (handled elsewhere), ERROR "Visualizzazione non consentita - ricetta scaduta", "Presa in carico non consentita - Ricetta non erogabile". The number of procedures does not predict the verdict.
- FSE status `5` = "Presa in carico": it can already have a CUP booking. Any booking found wins over the FSE status.
- Expiry exists only in the per-prescription detail (CUP list `dataScadenza` is null, FSE list has none); validity ranges from 180 to ~725 days.
- Map links must use the building's full address (name, street and number, CAP, city, province from `unita` / `sede`); the department address lacks the house number and pins the wrong place.
- A referto cannot be linked to its prescription by id: FSE `/visite/nre/dettaglio` returns 404 for completed (status 8) prescriptions and referto lists carry no NRE. Listing, opening and downloading referti do not mark them read.
- CUP sometimes returns transient non-JSON error pages during a load; reruns succeed. Concurrency of 4 per portal is fine.
- reCAPTCHA re-challenges often in the automated window; a persistent profile helps somewhat. Neither portal sends a CSP header (that is why the bookmarklet works).
- CUP rules (only relevant if booking is ever built): cancel up to 48 h before, move up to 24 h before.

## Open items

- Lock test: whether the verdict call locks a bookable prescription (three probes showed no FSE status change; assumed non-locking).
- Captcha-skip test: whether `/prescrizione` works with the saved tessera after a CUP login without the Gestione step. If yes, the Gestione step could be dropped.
