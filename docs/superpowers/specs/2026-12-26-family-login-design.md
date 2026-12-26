# Family login and hosting: design

Approved by the owner on 2026-12-26: one family account with the owner and their wife in it, where both see everything. It will run on the owner's Linux server with Docker.

## Approaches

| Approach | Trade-off |
|---|---|
| **One family per installation, one login per person, everything shared (picked)** | A lost device or password concerns one login; no family tables or per-person rules |
| One password for the whole family | Simplest, but changing it logs everyone out |
| Private diaries | Offered and declined |
| Sign-in through Google | No passwords, but needs a public domain and an outside service |

## Rules

- One installation is one family. Every login may see and change everything.
- There is no sign-up page. `scripts/manage_users.py` creates logins and resets passwords; it asks for the password, so it never lands in the shell history.
- Every `/api` route needs a login except logging in. A test walks all routes, so a new one cannot be forgotten.
- Passwords: at least 10 characters, stored with scrypt. Five wrong tries make that name wait a minute.
- A session lasts 90 days. The browser holds a random token in a cookie that scripts cannot read (`HttpOnly`, `SameSite=Strict`, and `Secure` when hosted). The database holds only its hash.
- Changing a password logs out the other devices of that login; a reset or removal logs out all of them.
- The diary opens on the person with the same name as the login, unless another was chosen on this device.

## Hosting

- Only the web server is published, and only to the server itself (`127.0.0.1:8080`). Either `docker-compose.https.yml` adds Caddy with an automatic certificate, or the owner's existing web server forwards to it.
- Images contain code only: no `.env`, no `data/`.
- A backup service copies the database every day into `data/backups/` and keeps 14.

See [HOSTING.md](../../HOSTING.md).
