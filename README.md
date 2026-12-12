# MediChannel — Hospital Channelling and Appointment System

Secure, real-time hospital channelling for **Lanka Care Hospital**: patients book physical or
online consultations, follow a live queue, chat privately with their doctor during an online
consultation, read the consultation summary and prescription, and leave feedback. Doctors run
their sessions and consultations. Managers run Reception, sessions, notices, moderation and
reports. Administrators manage staff accounts and an immutable audit log.

Built for **IT404050 Full Stack Development — Assignment 2** with Next.js (App Router),
Spring Boot (REST + WebSocket/STOMP) and PostgreSQL only, deployed on free hosting.

> This README is mirrored in both repositories and documents the whole system:
> live URLs, repositories, environment variables, local setup, every REST endpoint,
> the WebSocket contract, business rules, deployment, and a copy-paste `curl` cookbook.

---

## 1. Live system (all verified)

| What | URL |
|---|---|
| **Frontend — production** | https://medichannel-frontend-react.vercel.app |
| **Frontend — beta** | https://medichannel-frontend-nxt-rct-4ybx-beta.vercel.app |
| Frontend — mirror | https://medichannel-frontend-nxt-rct-seven.vercel.app |
| **REST API base** | `https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/api/v1` |
| Health endpoint | `https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/actuator/health` |
| **WebSocket (STOMP)** | `wss://evening-plains-20028-0ce7ee55df0f.herokuapp.com/ws` |
| Database | Heroku Postgres `postgresql-rigid-99568` (plan `essential-0`, PostgreSQL 18.4) |
| Backup demo recording | linked on the report cover (Google Drive, 8–10 min) |

All three frontend deployments are Vercel projects built from the **same repository, branch
`main`** — every push to `main` auto-deploys all of them. Each frontend proxies REST calls
server-side (`/api/backend/*`) and connects the browser directly to the WebSocket URL above.

## 2. Repositories

| Repository | Contents |
|---|---|
| Frontend (Next.js) | https://github.com/ashandhanushka660/medichannel-frontend-nxt-rct |
| Backend (Spring Boot) | https://github.com/ashandhanushka660/medichannel-backend-react |

The backend repository also carries the Heroku git remote
(`https://git.heroku.com/evening-plains-20028.git`) used for API deployments.

## 3. Architecture

```
Browser (React / Next.js App Router)
   │  HTTPS · HttpOnly Secure __Host- cookie (browser never sees the JWT)
   ▼
Next.js BFF route handlers  /api/backend/*  ── attaches Bearer token server-side
   │  HTTPS (server-side API_URL)
   ▼
Spring Boot REST API  /api/v1   ····  Spring WebSocket STOMP  /ws
   │                                    (queue, availability, chat,
   │                                     typing, notifications topics)
   ▼
PostgreSQL (Heroku Postgres) — AES-256-GCM encrypted personal/medical columns,
                               HMAC-SHA256 lookup hashes, bcrypt password hashes
```

- **Frontend**: Next.js App Router + React 19, self-hosted Tailwind, role workspaces
  (public / patient / doctor / manager / admin), reusable components, bound forms with
  field-level errors, loading/empty/error states, responsive, strict CSP.
- **Backend**: layered Spring Boot (controller → service → repository → entity, DTOs at the
  edge), Bean Validation, one global error handler, Spring Security with JWT + role and
  ownership checks, Flyway migrations (currently **V31**), Caffeine TTL caches.
- **Auth flow**: `POST /auth/login` returns a short-lived JWT; the Next.js BFF stores it in an
  HttpOnly `Secure` `__Host-` cookie. Direct API testing uses
  `Authorization: Bearer <accessToken>` (all `curl` examples below).
  5 failed logins lock an account for 15 minutes; one generic error message prevents
  account enumeration.

## 4. Roles and demo accounts

Four roles: `CUSTOMER`, `DOCTOR`, `MANAGER`, `ADMIN`. Fictional demo accounts exist on the
live database; the shared demo password is set in the Heroku config var `APP_DEMO_PASSWORD`
and is supplied with the submission form — it is never committed to either repository.

| Role | Demo email |
|---|---|
| Patient | `patient1@medichannel.demo` (…up to patient20) |
| Doctor | `bimal.fernando@medichannel.demo`, `akila.deshapriya@medichannel.demo`, `hasini.karunaratne@medichannel.demo` (first.last for all 40 seeded doctors) |
| Manager | `manager@medichannel.demo` |
| Admin | `admin@medichannel.demo` |

## 5. Technology stack

- **Frontend**: Next.js (App Router), React 19, TypeScript, self-hosted Tailwind CSS 3.4,
  `@stomp/stompjs` over the native `wss://` WebSocket (no SockJS).
- **Backend**: Java 21, Spring Boot 4, Spring Security (JWT), Spring Data JPA, Spring
  WebSocket (STOMP), Flyway, Caffeine, PostgreSQL driver, Maven.
- **Database**: PostgreSQL 18 with UUID keys, FK/UNIQUE/CHECK constraints, partial indexes,
  a row-locking trigger for appointment numbers, and encrypted columns.
- **Hosting**: Vercel (frontend), Heroku (API + WebSockets), Heroku Postgres (database).

## 6. Environment variables (names only — values are never committed)

**Frontend (Vercel, server-side only):**

| Variable | Purpose |
|---|---|
| `API_URL` | Backend origin, no `/api` suffix (e.g. `https://evening-plains-20028-0ce7ee55df0f.herokuapp.com`) |

**Backend (Heroku config vars):**

| Variable | Purpose |
|---|---|
| `DB_URL` | JDBC URL of the PostgreSQL database (`sslmode=require`) |
| `DB_USERNAME` / `DB_PASSWORD` | Database credentials |
| `JWT_SECRET` | Base64 32-byte signing secret |
| `ENCRYPTION_KEY` | AES-256-GCM key for personal/medical columns |
| `HMAC_SECRET` | HMAC-SHA256 key for email/NIC lookup hashes |
| `APP_FRONTEND_ORIGIN` | Comma-separated exact allowed origins (no wildcards) |
| `APP_ADMIN_EMAIL` / `APP_ADMIN_PASSWORD` | First-admin bootstrap |
| `APP_DEMO_SEED` / `APP_DEMO_PASSWORD` | Optional demo data seeding (off in production) |
| `SPRING_PROFILES_ACTIVE`, `PORT` | Set by the platform |

## 7. Running locally

### Backend

```bash
git clone https://github.com/ashandhanushka660/medichannel-backend-react
cd medichannel-backend-react

# create .env (never commit it) with DB_URL, DB_USERNAME, DB_PASSWORD,
# JWT_SECRET, ENCRYPTION_KEY, HMAC_SECRET (Base64 32-byte values)
./mvnw spring-boot:run        # listens on :8080, runs Flyway on start
```

### Frontend

```bash
git clone https://github.com/ashandhanushka660/medichannel-frontend-nxt-rct
cd medichannel-frontend-nxt-rct
npm install
echo 'API_URL=http://localhost:8080' > .env.local   # server-side only
npm run dev                                      # http://localhost:3000
```

## 8. Tests

**Backend (285 `@Test`, PostgreSQL-backed integration tests included):**

```bash
docker run -d --name medichannel-test \
  -e POSTGRES_PASSWORD=local_test_only_password \
  -e POSTGRES_DB=medichannel_test -p 55432:5432 postgres:18
./mvnw test
```

**Frontend (117 checks + smoke suite):**

```bash
npm run lint && npm test          # contract + smoke checks
npx tsc --noEmit
npm run build
SMOKE_BASE_URL=http://localhost:3000 npm run test:smoke
```

## 9. Business rules (as implemented)

| Rule | Behaviour |
|---|---|
| BR-01 | Session: one doctor, date, start/end, type, capacity 1–60, minutes/patient 5–30, fee, status; physical needs a room |
| BR-02 | No overlapping doctor or room sessions (service + DB checks) |
| BR-03 | Appointment numbers per session start at 1, unique, never reused; row-locking BEFORE INSERT trigger |
| BR-04 | One active appointment per patient per session |
| BR-05 | Booking closes 60 min before physical / 30 min before online sessions |
| BR-06 | Estimated time = start + (number − 1) × minutes/patient + delay |
| **BR-07 (amended 12 Dec)** | **Patient may cancel until 60 min before a physical / 30 min before an online session, paid or unpaid — reason required. Doctor/manager cancels are not time-limited.** |
| BR-08 | BOOKED → ARRIVED (reception) → IN_CONSULTATION → COMPLETED; no-show = NO_SHOW; online goes BOOKED → IN_CONSULTATION |
| BR-09 | Online room opens only when the doctor starts that appointment; only that patient + doctor; read-only after end |
| BR-10 | Sri Lankan NIC, `07XXXXXXXX` phone, unique email/NIC (HMAC), password 8+ with letter/number/symbol, SLMC registration format |
| BR-11 | History is never deleted (status changes only); Asia/Colombo time; NUMERIC money |

## 10. API error envelope and status codes

Every error returns the same JSON shape (no stack traces, no personal data):

```json
{ "success": false, "errorCode": "DATA_CONFLICT",
  "message": "Appointments can be cancelled until 60 minutes before the session starts.",
  "referenceId": "…", "timestamp": "2026-12-12T14:42:01Z" }
```

Status codes: `200` OK · `201` created · `204` no content · `400` validation · `401`
unauthenticated · `403` role/ownership denied · `404` not found · `409` state conflict.
Long lists are paginated (`?page=&size=` → `{content, page, size, totalElements, totalPages}`).

## 11. REST API catalogue (`/api/v1`)

### Auth & profile (public / owner)
| Method | Endpoint |
|---|---|
| POST | `/auth/register` — email, password, confirmPassword |
| POST | `/auth/login` → `{accessToken, user}` |
| GET | `/auth/me` |
| POST | `/auth/logout` |
| POST | `/auth/ws-ticket` → one-time WebSocket ticket |
| POST | `/auth/change-password` |
| POST / GET / PUT | `/patients/me` — patient profile (NIC, DOB, phone, address…) |

### Public catalogue
| Method | Endpoint |
|---|---|
| GET | `/doctors`, `/doctors/{id}`, `/doctors/{id}/reviews` |
| GET | `/public/doctors` — cached public directory |
| GET | `/specialisations` |
| GET | `/sessions?doctorId=&specialisationId=&date=&from=&to=&q=&consultationType=` |
| GET | `/sessions/search?…&page=&size=` — paginated discovery |
| GET | `/sessions/{sessionId}/queue` — now-serving / position summary |
| GET | `/notices`, `/notices/paged` |

### Patient appointments & payments (CUSTOMER)
| Method | Endpoint |
|---|---|
| POST | `/appointments` — `{sessionId, reason, period?}` → number, estimate, reference |
| POST | `/appointments/preferred-slot` — book a preferred number |
| GET | `/appointments/me`, `/appointments/me/active`, `/appointments/me/history?page=&size=` |
| GET | `/appointments/{id}` |
| PATCH | `/appointments/{id}/cancel` — `{reason}` (BR-07 rule above) |
| PATCH | `/appointments/{id}/hide` — clear a closed visit from my view |
| POST | `/appointments/{id}/consultation/join` |
| POST | `/appointments/{id}/payments` — `{method: CASH\|CARD}` (self-pay) |
| GET | `/appointments/{id}/payments`, `/payments/me` |

### Consultation chat, summary, feedback (patient + treating doctor only)
| Method | Endpoint |
|---|---|
| GET | `/appointments/{id}/chat/messages?limit=` |
| POST | `/appointments/{id}/chat/messages` — `{content}` (≤1000 chars) |
| GET / POST / PUT | `/appointments/{id}/summary` — symptoms, diagnosis, treatment, prescription, follow-up |
| POST | `/appointments/{id}/review` — `{rating 1–5, comment?}` (one per completed visit, after summary exists) |
| GET | `/reviews/me`, `/reviews/me/paged` |

### Notifications (owner)
| Method | Endpoint |
|---|---|
| GET | `/notifications`, `/notifications/unread-count` |
| PATCH | `/notifications/{id}/read`, `/notifications/read-all` |

### Doctor portal (DOCTOR)
| Method | Endpoint |
|---|---|
| GET | `/doctor/profile`, `/doctor/sessions`, `/doctor/sessions/{id}/queue` |
| GET | `/doctor/appointments`, `/doctor/appointments/active`, `/doctor/appointments/history`, `/doctor/appointments/{id}` |
| PATCH | `/doctor/appointments/{id}/accept`, `/decline`, `/cancel` (reason, any time), `/arrive`, `/start`, `/complete`, `/no-show`, `/complete-and-advance`, `/hide` |
| PATCH | `/appointments/{id}/delay` — `{delayMinutes}` (queue delay; closes at the booking cutoff) |

### Manager / admin management
| Method | Endpoint |
|---|---|
| GET / POST / PUT / PATCH | `/specialisations` (+ `/activate`, `/deactivate`) |
| GET / POST / PUT / PATCH | `/rooms` (+ `/activate`, `/deactivate`) |
| GET | `/doctors/manage`, `/sessions/manage?from=&to=&page=&size=`, `/sessions/available-doctors` |
| POST / PUT / PATCH / DELETE | `/doctors` (+ `/availability`), `/sessions` |
| PATCH | `/sessions/{id}/open`, `/start`, `/complete`, `/cancel` (reason, cascades + notifies), `/delay`, `/reschedule` |
| GET / POST / DELETE | `/manager/doctor-availability-blocks` |
| GET / POST | `/reports/overview` — live dashboard aggregates (SQL/JPA) |

### Reception (MANAGER/ADMIN)
| Method | Endpoint |
|---|---|
| GET | `/admin/appointments?date=&sessionId=&doctorId=&status=` |
| GET | `/admin/appointments/{id}`, `/admin/payments`, `/admin/appointments/{id}/payments` |
| PATCH | `/admin/appointments/{id}/arrive` — mark ARRIVED |
| POST | `/appointments/{id}/payments` — record CASH/CARD payment |
| POST | `/admin/appointments/walk-in` — `{sessionId, firstName, lastName, phone, reason}` |

### Notices, feedback moderation, admin, audit
| Method | Endpoint |
|---|---|
| GET / POST / PUT / PATCH / DELETE | `/notices` (+ `/publish`, `/withdraw`, `/manage`) |
| GET | `/reviews/manage(/paged)` |
| PATCH | `/reviews/{id}/approve`, `/reviews/{id}/hide`; DELETE `/reviews/{id}` |
| GET | `/admin/users?role=&status=`, `/admin/users/{id}`, `/admin/stats` |
| POST | `/admin/users` — `{role, email, password, confirmPassword, firstName, lastName}`; `/admin/managers` |
| PATCH | `/admin/users/{id}` (status), `/admin/users/{id}/activate|suspend|disable|unlock` |
| POST | `/admin/users/{id}/reset-password` → temporary password, forced change on first login |
| GET | `/audit-logs?page=&size=` — logins, account changes, session cancellations, every consultation-record open (user, action, time, IP) |

## 12. WebSocket contract (STOMP over `wss://`)

1. `POST /auth/ws-ticket` → `{ticket}` (one-time, expires quickly).
2. Connect to `wss://…/ws` with STOMP frame header `Authorization: Bearer <ticket>`.
3. Every subscription and message send is permission-checked server-side; chat content is
   capped at 1000 characters; the client reconnects automatically after a network drop.

| Destination | Direction | Purpose |
|---|---|---|
| `/topic/sessions/{sessionId}/queue` | subscribe | RT-01 live now-serving / queue updates |
| `/topic/sessions` | subscribe | RT-02 availability after booking/cancellation |
| `/topic/appointments/{id}/chat` | subscribe | RT-03 private consultation chat |
| `/topic/appointments/{id}/typing` | subscribe | RT-03 typing indicator |
| `/topic/appointments/{id}/status` | subscribe | live appointment status change |
| `/user/queue/notifications` | subscribe | RT-04 called / 3-away / delayed / cancelled / started |
| `/user/queue/errors` | subscribe | server error messages |
| `/app/appointments/{id}/chat` | send | chat message `{content}` |
| `/app/appointments/{id}/typing` | send | typing state `{typing}` |

## 13. `curl` cookbook (verified against the live API)

Set up once:

```bash
API=https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/api/v1

login() {  # login <email>
  curl -s -H 'Content-Type: application/json' \
       -d "{\"email\":\"$1\",\"password\":\"$DEMO_PASSWORD\"}" "$API/auth/login" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["accessToken"])'
}
DEMO_PASSWORD='<demo password from the submission form>'
PATIENT=$(login patient1@medichannel.demo)
DOCTOR=$(login bimal.fernando@medichannel.demo)
MANAGER=$(login manager@medichannel.demo)
ADMIN=$(login admin@medichannel.demo)
```

**Health & public data**

```bash
curl -s https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/actuator/health
curl -s "$API/sessions/search?date=2026-12-13&consultationType=ONLINE&page=0&size=5"
curl -s "$API/doctors" | head -c 400
curl -s "$API/sessions/<sessionId>/queue"
curl -s "$API/notices/paged?page=0&size=5"
```

**Register + profile + book + pay + cancel (patient)**

```bash
curl -s -H 'Content-Type: application/json' -d '{
  "email":"qa.reader@example.com","password":"Str0ng#Pass","confirmPassword":"Str0ng#Pass"}' \
  "$API/auth/register"

curl -s -H "Authorization: Bearer $PATIENT" -H 'Content-Type: application/json' -d '{
  "firstName":"Amaya","lastName":"Perera","phone":"0771234567",
  "nic":"199512304567","dateOfBirth":"1995-12-30","gender":"FEMALE",
  "address":"12 Galle Rd, Colombo"}' "$API/patients/me"

# book (returns appointmentNumber, estimated time, room for physical, bookingReference)
curl -s -H "Authorization: Bearer $PATIENT" -H 'Content-Type: application/json' \
     -d '{"sessionId":"<sessionId>","reason":"Persistent cough for a week"}' \
     "$API/appointments"

curl -s -H "Authorization: Bearer $PATIENT" "$API/appointments/me/active"
curl -s -H "Authorization: Bearer $PATIENT" "$API/appointments/me/history?page=0&size=20"

# self-pay (CASH or CARD)
curl -s -X POST -H "Authorization: Bearer $PATIENT" -H 'Content-Type: application/json' \
     -d '{"method":"CARD"}' "$API/appointments/<appointmentId>/payments"

# cancel — allowed until 60 min (physical) / 30 min (online) before start, paid or not
curl -s -X PATCH -H "Authorization: Bearer $PATIENT" -H 'Content-Type: application/json' \
     -d '{"reason":"Cannot attend that day."}' \
     "$API/appointments/<appointmentId>/cancel"
```

**Consultation: join, chat, summary, feedback**

```bash
curl -s -X POST -H "Authorization: Bearer $PATIENT" \
     "$API/appointments/<appointmentId>/consultation/join"

curl -s -H "Authorization: Bearer $PATIENT" \
     "$API/appointments/<appointmentId>/chat/messages"

curl -s -X POST -H "Authorization: Bearer $PATIENT" -H 'Content-Type: application/json' \
     -d '{"content":"Hello doctor, I have a question."}' \
     "$API/appointments/<appointmentId>/chat/messages"

curl -s -H "Authorization: Bearer $PATIENT" "$API/appointments/<appointmentId>/summary"

# feedback — after the doctor published the summary (rating 1–5)
curl -s -X POST -H "Authorization: Bearer $PATIENT" -H 'Content-Type: application/json' \
     -d '{"rating":5,"comment":"Very clear explanation."}' \
     "$API/appointments/<appointmentId>/review"

curl -s -H "Authorization: Bearer $PATIENT" "$API/reviews/me"
```

**Doctor: run the session and consultation**

```bash
curl -s -H "Authorization: Bearer $DOCTOR" "$API/doctor/sessions"
curl -s -H "Authorization: Bearer $DOCTOR" "$API/doctor/appointments/active"

curl -s -X PATCH -H "Authorization: Bearer $DOCTOR" -H 'Content-Type: application/json' -d '{}' \
     "$API/doctor/appointments/<appointmentId>/accept"
curl -s -X PATCH -H "Authorization: Bearer $DOCTOR" -H 'Content-Type: application/json' -d '{}' \
     "$API/doctor/appointments/<appointmentId>/start"
curl -s -X PATCH -H "Authorization: Bearer $DOCTOR" -H 'Content-Type: application/json' -d '{}' \
     "$API/doctor/appointments/<appointmentId>/complete"
curl -s -X PATCH -H "Authorization: Bearer $DOCTOR" -H 'Content-Type: application/json' \
     -d '{"reason":"Patient asked to cancel by phone."}' \
     "$API/doctor/appointments/<appointmentId>/cancel"     # allowed any time

# publish the clinical summary (patient sees it immediately)
curl -s -X POST -H "Authorization: Bearer $DOCTOR" -H 'Content-Type: application/json' -d '{
  "symptoms":"Fever and sore throat for three days.",
  "diagnosis":"Acute viral pharyngitis.",
  "treatmentNotes":"Rest, fluids, symptomatic care.",
  "prescription":"Paracetamol 500 mg every 6 hours as needed.",
  "followUpInstructions":"Return if fever persists beyond 48 hours.",
  "followUpDate":null}' \
  "$API/appointments/<appointmentId>/summary"

# queue delay closes at the booking cutoff
curl -s -X PATCH -H "Authorization: Bearer $DOCTOR" -H 'Content-Type: application/json' \
     -d '{"delayMinutes":10}' "$API/appointments/<appointmentId>/delay"
```

**Manager: Reception, sessions, reports, moderation**

```bash
curl -s -H "Authorization: Bearer $MANAGER" \
     "$API/admin/appointments?date=$(date +%F)"
curl -s -X PATCH -H "Authorization: Bearer $MANAGER" \
     "$API/admin/appointments/<appointmentId>/arrive"
curl -s -X POST -H "Authorization: Bearer $MANAGER" -H 'Content-Type: application/json' \
     -d '{"method":"CASH"}' "$API/appointments/<appointmentId>/payments"
curl -s -X POST -H "Authorization: Bearer $MANAGER" -H 'Content-Type: application/json' -d '{
  "sessionId":"<sessionId>","firstName":"Nimal","lastName":"Silva",
  "phone":"0777654321","reason":"Walk-in fever"}' "$API/admin/appointments/walk-in"

curl -s -H "Authorization: Bearer $MANAGER" "$API/sessions/manage?from=$(date +%F)&to=$(date +%F)&page=0&size=20"
curl -s -X PATCH -H "Authorization: Bearer $MANAGER" -H 'Content-Type: application/json' \
     -d '{"reason":"Doctor unavailable."}' "$API/sessions/<sessionId>/cancel"
curl -s -H "Authorization: Bearer $MANAGER" "$API/reports/overview"
curl -s -H "Authorization: Bearer $MANAGER" "$API/reviews/manage/paged?page=0&size=20"
```

**Admin: users and audit**

```bash
curl -s -H "Authorization: Bearer $ADMIN" "$API/admin/users?role=DOCTOR&status=ACTIVE"
curl -s -X POST -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{
  "role":"MANAGER","email":"m2@example.com","password":"Str0ng#Pass",
  "confirmPassword":"Str0ng#Pass","firstName":"Ruwan","lastName":"Jay"}' "$API/admin/users"
curl -s -X POST -H "Authorization: Bearer $ADMIN" "$API/admin/users/<userId>/reset-password"
curl -s -X PATCH -H "Authorization: Bearer $ADMIN" "$API/admin/users/<userId>/suspend"
curl -s -H "Authorization: Bearer $ADMIN" "$API/audit-logs?page=0&size=20"
```

**Security checks (permission, CORS, WebSocket)**

```bash
# role denial — a patient token on staff endpoints returns 403
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $PATIENT" "$API/admin/users"
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $PATIENT" "$API/reports/overview"

# WebSocket ticket + handshake from an allowed origin returns 101
TICKET=$(curl -s -X POST -H "Authorization: Bearer $PATIENT" "$API/auth/ws-ticket" \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["ticket"])')
curl -s -i --http1.1 \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  -H 'Origin: https://medichannel-frontend-react.vercel.app' \
  https://evening-plains-20028-0ce7ee55df0f.herokuapp.com/ws
# an unknown Origin is refused with 403

# wrong login (one generic message, lockout after 5 tries)
curl -s -H 'Content-Type: application/json' \
     -d '{"email":"patient1@medichannel.demo","password":"wrong"}' "$API/auth/login"
```

**Encryption evidence at rest (ciphertext, never plaintext)**

```bash
heroku pg:psql -a evening-plains-20028 -c \
  "select left(first_name_encrypted,3) prefix, length(first_name_encrypted) len from patients limit 3;"
heroku pg:psql -a evening-plains-20028 -c \
  "select left(content,3) prefix, length(content) len from chat_messages order by sent_at desc limit 3;"
# the same record is readable only through the patient's or treating doctor's API view
```

## 14. Deployment

```bash
# API (backend repo): pushes main to Heroku and releases a new version
git push heroku main
heroku releases -a evening-plains-20028        # current release runs the API above
heroku pg:info -a evening-plains-20028

# Frontend: every push to main auto-builds all Vercel projects
git push origin main
vercel list medichannel-frontend-react         # production frontend project
```

Deployment order for a fresh environment: database → Spring Boot API (Flyway migrates on
boot) → frontend (set `API_URL`, then set the backend's `APP_FRONTEND_ORIGIN` to the exact
frontend origin). Keep `APP_DEMO_SEED=false` in production.

## 15. Security summary

- HTTPS everywhere; `wss://` for WebSockets; exact-origin CORS + WebSocket origin checks.
- Passwords: bcrypt only. JWTs live in HttpOnly `Secure` `__Host-` cookies set by Next.js
  route handlers — never in JS-readable storage.
- AES-256-GCM (random IV per value) encrypts patient identity, reason for visit, diagnosis,
  advice, prescription and chat; HMAC-SHA256 columns keep email/NIC searchable and unique.
- Role and ownership checks on every request in Spring Security and the service layer —
  hiding a button in the UI is never the only control.
- Append-only audit log (login, account changes, session cancellations, every consultation
  record opened) with user, action, timestamp and IP; update/delete blocked in the database.
- Secrets only from environment variables; never committed to either repository.

## 16. Group MediChannel

| Member | ID | GitHub | Responsibility |
|---|---|---|---|
| P.A. Dhanushka | WCM/24/B1/26 | wcm24b126-hue | Team leader; database, auth/roles, encryption, integration |
| B. Vinojan | WCM/24/B2/29 | LkMadMan | WebSockets, role pages, feedback, notices |
| S. Kapilan | SIS/24/B1/07 | — | Database, authentication, encryption |
| M.H.M. Fahim | WCM/24/B2/12 | Fahim10001 | Frontend, UI design, QA, documentation |
| H.M. Hasfak | SIS/24/B2/19 | Hasfak7 | QA, documentation, presentation |

Feature branches + pull requests into `main`; CI runs lint, tests and a production build
on every push and pull request.
