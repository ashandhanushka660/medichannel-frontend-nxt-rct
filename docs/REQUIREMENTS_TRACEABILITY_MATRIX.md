# MediChannel — Requirements Traceability Matrix (IT404050 Assignment 2)

Brief source: `~/Documents/IT404050_Assignment_2_-_MediChannel_Brief.docx`. Original numbering preserved.

| Req ID | Description | Frontend | Backend | Database | Security/Auth | Test | Result |
|--------|-------------|----------|---------|----------|---------------|------|--------|
| BR-01 | Session: doctor, date, times, type, max patients 1–60, minutes 5–30, fee LKR, status; physical needs room, online doesn't | `src/app/manager/sessions/page.tsx` schedule/edit form and `public/mediclinic-system.html` | `DoctorSessionService`, `DoctorSessionController` | `doctor_sessions` table + CHECK constraints | MANAGER/ADMIN only create/edit | `manager-workspace-pages.test.mjs`, backend `DoctorSession*Tests` | IMPLEMENTED IN SOURCE; live manager write flow not re-tested |
| BR-02 | Doctor/room overlapping sessions forbidden | n/a | `DoctorSessionService` overlap check | DB trigger `no_overlap` | MANAGER | integration tests | PASS |
| BR-03 | Appointment numbers start at 1, unique, never reused, never exceed max, even concurrent | booking success card + client capacity check | `AppointmentService.book` + `BEFORE INSERT` trigger locking session row | `appointments.appointment_number` trigger | CUSTOMER | appointment API/integration tests, DB number allocation tests | PASS (local) |
| BR-04 | One active appointment per patient per session | booking form | `AppointmentService` + partial unique index | partial unique index | CUSTOMER | integration tests | PASS |
| BR-05 | Booking closes 1h before physical, 30m before online | session card disables Book | `AppointmentService` cutoff check | n/a | CUSTOMER | local runtime checks of both consultation types | PASS |
| BR-06 | Estimated time = start + (n-1)*minutes + delay | success card | `AppointmentService` estimate | n/a | n/a | local runtime booking check | PASS |
| BR-07 | Cancel unpaid until 3h before; cancelled kept | appointments page (BOOKED + PENDING only) | `AppointmentService.cancel` | status preserved | CUSTOMER owns | appointment API tests + UI contract tests | PASS |
| BR-08 | Status flow BOOKED→ARRIVED→IN_CONSULTATION→COMPLETED; NO_SHOW; online skips ARRIVED | appointments UI | `AppointmentService` transitions | status enum CHECK | role-gated | lifecycle tests | PASS |
| BR-09 | Consultation room opens only when doctor starts; only patient+doctor; read-only when ended | `public/mediclinic-app.js` consult view | `ChatService` + `ChatWebSocketController` | `chat_messages` | WS dest auth | WS interceptor + lifecycle tests | PASS (local) |
| BR-10 | NIC 9+V/X or 12 digits; phone 07XXXXXXXX; email+NIC unique; password 8–72 bytes with letter/number/symbol | register form + patient profile form | `AuthService`, `PasswordPolicy`, `PatientService` | unique constraints + HMAC lookup | public register / CUSTOMER profile | validation tests + UI contract tests | PASS |
| BR-11 | History never deleted; Asia/Colombo times; NUMERIC money | all history views + per-row Clear from history | participant-scoped hide endpoints | triggers + NUMERIC(10,2) + hide timestamps | owner/doctor scoped + audit | history-clear + appointment API tests | PASS |
| RT-01 | Live "now serving" number updates instantly | queue card (REST + WebSocket) | `SessionQueueService.broadcast` | n/a | WS /topic | local runtime verification + UI contract tests | PASS |
| RT-02 | Numbers left update live after booking/cancel | session cards + queue card | `SessionQueueService.broadcast` on book/cancel/pay | n/a | WS /topic | local runtime verification + UI contract tests | PASS |
| RT-03 | Private chat with typing + connection status, messages saved encrypted | `src/components/appointments/consultation-chat.tsx` uses STOMP with REST polling fallback | `ChatService` + `ChatWebSocketController` | encrypted `chat_messages` | WS ticket and destination authorization | `consultation-chat.test.mjs`, backend lifecycle + interceptor tests | IMPLEMENTED IN SOURCE; live publish/reconnect not re-tested |
| RT-04 | Notifications: 3-away, called, delayed, cancelled, consultation started | toast + badge with direct consultation links | `NotificationService` | `notifications` | user queue | local runtime verification + UI contract tests | PASS |
| Auth | BCrypt, JWT 15m, HTTP-only cookie, lockout 5/15m, session restore | login/register forms, `mediclinic-api.js` | `SecurityConfig`, `JwtService`, `AccountLockout` | users | HttpOnly Secure cookie | `AuthControllerTest`, security tests | PASS |
| RBAC | 4 roles, server-side enforcement, IDOR protection | `data-roles` nav (UI only) | `SecurityConfig`, `AppointmentAccessPolicy` | role FK | all endpoints | `SecurityAuthorizationPostgresIntegrationTests` | PASS |
| Admin | create doctor/manager, list/search, activate/deactivate, reset password | admin view | `AdminPortalController` | users/doctors | ADMIN only | `AdminPortalPostgresIntegrationTests` + UI contract tests | PASS — reset password wired in admin panel |
| Manager | sessions, rooms, doctors, reception, payments, notices, feedback, reports, walk-in booking | Next.js manager pages now call session, doctor, room, report, payment, arrival and walk-in APIs | `DoctorSessionController`, `DoctorController`, `RoomController`, `ReportController`, `AdminController`, payment controller | sessions/rooms/etc. | MANAGER endpoints enforced by backend | `manager-workspace-pages.test.mjs`; backend integration tests | MOST CORE FLOWS IMPLEMENTED; notice/feedback moderation and some catalog lifecycle endpoints still need live verification |
| Walk-in booking | reception registers an on-site patient and issues a queue number | `src/app/manager/reception/page.tsx` | `AdminController.bookWalkIn`, `AppointmentService.bookWalkIn` | users, patients, appointments | ADMIN/MANAGER | API contract + manager workflow tests | IMPLEMENTED IN SOURCE; live booking not re-tested |
| Patient requirements | book physical/online, view and cancel own visits, follow queue, join online consultation, read summary, give feedback, manage profile | index, appointments, consult and profile views | appointment, queue, chat, summary, review and patient-profile APIs | appointments, queue, chat, summaries, reviews, patients | CUSTOMER ownership enforced | patient flow contract tests + backend lifecycle tests | IMPLEMENTED |
| Consultation summary | doctor writes; patient reads; encrypted; access rules | consult view summary section | `ConsultationSummaryService` | `consultation_summaries` | ownership + role | `ConsultationLifecyclePostgresIntegrationTests` | PASS (ADMIN/MANAGER blocked via `isStaff` removal) |
| Audit log | logins, account changes, session cancels, consultation opens | admin view | `AuditLogService` | `audit_logs` (V9) | ADMIN read | controller tests | PARTIAL — coverage limited |
| Notices | publish/approve/hide/delete | manager view (removed from admin) | `NoticeController` | `notices` (V8) | role-gated | UI contract + integration tests | PARTIAL — manager CRUD wired; no browser E2E |
| Feedback | 1–5 rating, one per completed, moderation | feedback form, duplicate state disabled | `ReviewService` | `reviews` | role-gated | integration tests + patient flow contract tests | PASS |
| Payments | simulated, PENDING/PAID, CASH/CARD, no duplicates | pay button | `PaymentService` | `payments` | CUSTOMER owns | integration tests | PASS |
| Caching | TTL cache for public lists | n/a | Caffeine TTL cache and invalidation in backend services | n/a | n/a | backend cache tests / inspection | IMPLEMENTED IN BACKEND SOURCE; production behavior not re-tested in this frontend checkout |
| Encryption at rest | AES-256-GCM + HMAC lookup | n/a | `AttributeConverter`s | encrypted columns | env keys | `PatientDataProtectionServiceTests` | PASS |
| WS auth | JWT/ticket on CONNECT; sender from Principal | STOMP client | `WebSocketAuthorizationInterceptor` | n/a | ticket scope | `WebSocketSecurityInterceptorTests` | PASS |
| Concurrency | booking race safety | n/a | trigger locking | DB trigger | n/a | integration tests | PASS |
| Persistence | records survive restart | n/a | JPA | FKs/indexes | n/a | restart tests | PASS (local) |
| Deployment | Vercel + Heroku + Supabase | Vercel deployment config and Next.js BFF | Heroku Spring Boot service | Supabase PostgreSQL / Flyway | environment secrets | frontend build and prior live checks | PARTIAL — the named Vercel production project and latest production deployment are unverified |
| Testing/docs | automated suites, ERD, report, slides | `npm test`, `npm run lint`, `npm run build` | backend tests exist, but were not run from this frontend checkout | n/a | n/a | 477 frontend tests; current frontend lint/build | FRONTEND CHECKS PASS; backend/live end-to-end evidence below is historical |
---

## Historical verification addendum — 23 November 2026

The table above is the original traceability snapshot. The following items were verified in the final redeployment cycle:

| Area | Final status | Evidence |
| --- | --- | --- |
| Manager create-account specialisation dropdown | PASS | `tests/manager-specialisations.test.mjs`; manager view now calls `loadAdminSpecialisations()` |
| Public demo credentials | REMOVED | No `data-fill-login` elements remain in `mediclinic-system.html`; credentials are supplied only via the LMS form |
| CORS for Vercel + VPS/Cloudflare frontends | PASS | Exact origins in `APP_FRONTEND_ORIGIN`; wildcard Vercel origin removed |
| WSS handshake | PASS | `101 Switching Protocols` for allowed origins, `403` for attacker origins |
| BFF secure cookie login | PASS | `__Host-medichannel_token` with `Secure; HttpOnly; SameSite=lax` |
| Caching | IMPLEMENTED | Caffeine TTL cache in backend service layer plus cacheable public responses |
| Submission artefacts | PASS | Final report PDF, slides PDF, 30-case test table, role manuals, peer assessment, demo script |

These items describe a prior redeployment cycle and do not verify the latest
frontend source or the named Vercel production project.

## Current source review addendum

The latest frontend source now includes API-backed manager reports, reception,
doctor/profile and room management, manager session scheduling/edit/delay/cancel,
and STOMP chat with typing indicators and REST polling fallback. The full
frontend suite, lint and production build pass locally. The previous live
deployment and manual end-to-end evidence remain historical and must be
repeated against the target production URLs. A browser smoke check served the
local production home page with HTTP 200 but received HTTP 502 for public-data
API requests, so backend integration is not currently verified.

Known gaps in the current repository evidence:

- The doctor-update DTO does not accept a biography, so the manager UI displays
  biography as read-only.
- The specialisation list endpoint returns active entries only. The UI avoids
  deactivation until the backend exposes a management list that can include
  inactive entries for reactivation.
- The backend repository is not checked out with this frontend workspace, so
  backend tests and any backend deployment are not verified here.
- The Vercel project named in the submission has not been confirmed to serve
  this latest source.
