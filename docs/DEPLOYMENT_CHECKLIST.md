# MediChannel — Deployment Checklist (IT404050 Assignment 2)

## Repositories and targets

| Component | Repository | Host |
| --- | --- | --- |
| Next.js frontend | `ashandhanushka660/medichannel-frontend-nxt-rct` | Vercel (Netlify alternative) |
| Spring Boot API | `medichannel-backend` | Heroku app `evening-plains-20028` |
| PostgreSQL | Supabase project | Supabase |

Both repositories deploy from their `main` branch. Legacy Render/Neon notes below are historical alternatives and are superseded by the current production stack.

## Heroku (backend, current production)

- App: `evening-plains-20028`
- API: `https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/`
- Health check: `/actuator/health` → `{"status":"UP"}`
- Current release: `v58`; backend source commit `a555f11`
- Build: Maven via the backend `Procfile` and `system.properties` (Java 21)
- Required env vars (names only):
  - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` (Supabase Session pooler; `DB_URL` must be JDBC and include `sslmode=require`)
  - `JWT_SECRET`, `ENCRYPTION_KEY`, `HMAC_SECRET` (independent Base64-encoded 32+ byte keys)
  - `APP_FRONTEND_ORIGIN` (exact Vercel production and preview origins; no wildcard)
  - `APP_ADMIN_EMAIL`, `APP_ADMIN_PASSWORD` (first-admin bootstrap; values supplied only through Heroku config)
  - `APP_DEMO_SEED=false` in production
  - `APP_RESET_ALL_PASSWORDS` must remain unset
- WebSocket: `/ws` (STOMP) with the same exact-origin allowlist as CORS
- Do not push documentation-only backend commits to the Heroku git remote; that would trigger an unnecessary redeploy.

## Vercel (frontend, primary)

- Create a Next.js project for `ashandhanushka660/medichannel-frontend-nxt-rct` at [vercel.com/new](https://vercel.com/new).
- Set the Vercel Node.js version to 24. GitHub Actions pins Node 24.22.1 and npm 10.8.2; Vercel may bundle another npm 11 release, which is allowed while the lockfile pins dependencies.
- GitHub Actions is the only deployment owner. Disable Vercel's automatic Git deployments to avoid duplicate builds.
- Add GitHub Actions environment secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`. Set repository variable `VERCEL_DEPLOY_ENABLED=true` only after the Vercel project and its environment variables are ready.
- Production deploys from `main` only after the `CI / validate` job passes. Protect `main` and require that check before merging.
- CI uses `npm ci`, `npm run lint`, `npm test`, and `npm run build`; the deploy job uses the pinned Vercel CLI 68.9.0 and deploys its prebuilt artifact.
- SonarCloud is opt-in: set `SONAR_ENABLED=true`, `SONAR_PROJECT_KEY`, `SONAR_ORGANIZATION`, and the `SONAR_TOKEN` secret only after configuring the project there.
- Required env vars (Project → Settings → Environment Variables):
  - `API_URL=https://evening-plains-20028-0ce7ee55df0f.herokuapp.com` (server-side only; no `NEXT_PUBLIC_` prefix)
- Set Heroku's `APP_FRONTEND_ORIGIN` to the exact Vercel production origin.
- The CSP `connect-src` is derived from `API_URL` at build time, so set `API_URL` before the first deploy and redeploy after changing it.
- WebSocket config route: `/api/realtime/config` returns the backend WS URL derived from `API_URL`.

## Netlify (frontend, alternative)

- Site: `medichannel`
- Branch: `main`
- Build: `npm run lint && npm run build`; publish `.next`
- Plugin: `@netlify/plugin-nextjs`
- Node: 24 (set in `netlify.toml`)
- Required env vars:
  - `API_URL=https://evening-plains-20028-0ce7ee55df0f.herokuapp.com` (server-side only; no `NEXT_PUBLIC_` prefix)
- The CSP `connect-src` is derived from `API_URL` at build time, so set `API_URL` before the first deploy and rebuild after changing it.
- WebSocket config route: `/api/realtime/config` returns the backend WS URL derived from `API_URL`.

## Supabase (database)

- Flyway runs at startup; the current live migration version is **29**.
- Use the **Session pooler** (`aws-0-<region>.pooler.supabase.com:5432`, user `postgres.<project-ref>`) for both Flyway and the app. The direct `db.<ref>.supabase.co` host is IPv6-only and Heroku cannot reach it.
- Restore the retained pre-V29 dump into a clean project, then let Flyway apply the remaining migrations on first boot.
- Never point local tests or demo seeding at the production project.

## WebSocket configuration

- Endpoint: `/ws` (SockJS + STOMP)
- Broker prefixes: `/app`, `/topic`, `/queue`
- Auth: short-lived 60s JWT ticket with `scope=ws`
- Reconnect: automatic with exponential backoff

## Migration process

- Forward-only migrations (never edit applied ones)
- Test against a disposable local PostgreSQL database first
- Production: never run destructive tests

## Production security

- HTTPS everywhere, `wss://` for WebSockets
- HSTS in production
- CSP hash-locked for inline scripts
- `X-Frame-Options: DENY`, `COOP: same-origin`
- No secrets in source or Git history
- Audit logs and `/topic/audit-logs` are ADMIN-only
- `audit_logs` is append-only: UPDATE/DELETE/TRUNCATE are blocked by database triggers
- Audit responses expose `userId` and `appointmentId`, never email or medical content
- Optional `AUDIT_TRUSTED_PROXIES` lists peers allowed to supply `X-Forwarded-For`
- Public ratings show only APPROVED reviews

## Post-deploy verification

1. `GET https://<backend>/actuator/health` returns `UP`.
2. `GET https://<frontend-site>/api/backend/wake` returns `{"status":"ready"}`.
3. `GET https://<frontend-site>/api/backend/doctors` returns the catalogue.
4. Register a patient, sign in, book an appointment, and confirm the queue card updates.
5. Sign in as ADMIN and confirm audit logs load.
6. From the admin Accounts panel, reset a doctor or manager password; confirm
   the account is unlocked, existing sessions are signed out and the action is
   written to the audit log.
7. Sign in as MANAGER and confirm notices load, publish, edit and delete from
   the manager dashboard; confirm the admin panel has no notice controls.
8. From the manager dashboard, book a walk-in patient, confirm the appointment
   appears in Reception, then mark arrival and record payment.
9. Confirm the browser console shows no CSP violations.
