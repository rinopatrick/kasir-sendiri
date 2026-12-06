# Piutang Reminder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the internal receivable-reminder slice from `docs/design/reminder-notifikasi-piutang.md` as far as the current repo can support honestly: authoritative in-app digest, reminder configuration, scoped recipients, snooze/follow-up facts, logical outbox/delivery state, scheduler CLI, and Telegram sending adapter seams, without pretending receivables-core or accounting journal integration already exists.

**Architecture:** Additive reminder module under `src/receivable-reminders/`, backed by additive SQLite migration v7. The module consumes a narrow open-items contract (`receivable_reminder_open_items`) that future `receivables-core` must provide; when that contract is absent the API/UI reports prerequisite state instead of fabricating piutang data. HTTP and client integration are thin, permission-enforced adapters over the domain service.

**Tech Stack:** Node 26 TypeScript, `node:sqlite`, node:test, React 19, Vite, no new runtime dependency.

## Global Constraints

- Never touch `src/accounting/`, `src/db/accounting-migration.ts`, `src/posting.ts`, or `src/transfers.ts`.
- Additive-only against existing domain; no accounting journal integration for piutang in this lane.
- TDD red-green-refactor; granular commits per green slice.
- `npm run verify` fully green before completion.
- UI must follow existing dense operational design and pass frontend-ui-engineering + no-ai-design-slop review.
- In-app digest is authoritative and must remain useful without internet/Telegram.
- Telegram/email/scheduler are optional; POS operation must not depend on them.
- Default timezone `Asia/Jakarta`; default send time `07:00`; privacy mode default `ringkas`.
- V1 is internal owner/staff only; no customer-facing reminder.

## Repository Reality / Interpretation Locked by This Plan

1. The current schema has no customers, receivable documents, credit-sale channel, or receivable payment allocation tables. `docs/specs/2026-12-02-credit-receivables-capability-map.md` confirms those belong to future `customer-credit-policy` and `receivables-core`, not this lane.
2. Therefore this lane must not invent fake piutang facts or a parallel receivables-core. It defines and tests the consumer contract `receivable_reminder_open_items` with these columns: `invoice_id`, `customer_id`, `customer_name`, `location_id`, `document_date`, `due_date`, `original_amount`, `outstanding_amount`, `status`.
3. If that view/table is absent, the digest returns `sourceStatus: 'unavailable'` and zero items, with an explicit prerequisite message. Once receivables-core creates the contract, the same engine activates without redesign.
4. Current deployment has no tenant table. Reminder rows carry `tenant_id` with the constant `local` so the dedupe key matches the design while remaining honest for this single-tenant local build.
5. `piutang.payment.create` and `customer.credit_hold.write` are registered as `reserved-future` only. This lane cannot implement payment posting or credit hold because those are receivables-core/customer-credit-policy capabilities.
6. Telegram bot token custody is security-sensitive. V1 implements the HTTPS adapter seam and CLI delivery path; interactive pairing/token wizard is deferred unless it can be implemented without plaintext secrets in normal app storage.
7. Email, Web Push, WhatsApp, SMS, customer-facing reminders, remote callback actions, and Windows Service are out of scope.

## File Structure

**New files**
- `src/receivable-reminders/types.ts` — public domain contracts and result types.
- `src/receivable-reminders/engine.ts` — pure bucket/date/digest/message/snooze logic.
- `src/receivable-reminders/store.ts` — SQLite repository, config/recipient/snooze/follow-up/outbox/run persistence.
- `src/receivable-reminders/service.ts` — permission-aware application service used by HTTP and CLI.
- `src/receivable-reminders/telegram.ts` — injected-fetch Telegram Bot API adapter.
- `src/receivable-reminders/cli.ts` — local scheduler executable (`node src/receivable-reminders/cli.ts --daily`).
- `src/client/reminder-api.ts` — typed client API wrapper.
- `src/client/screens/ReminderScreen.tsx` — digest + configuration/admin UI.
- `src/client/screens/reminder-model.ts` — testable client formatting/filter decisions.
- `tests/receivable-reminders-engine.test.ts`, `tests/receivable-reminders-store.test.ts`, `tests/receivable-reminders-http.test.ts`, `tests/client-reminder-model.test.ts` — seam tests.

**Shared additive edits**
- `src/db/schema.ts` — migration v7 tables only; required because schema ownership is centralized.
- `src/identity/permission-registry.ts` — register reminder permissions/routes/internal surfaces.
- `src/identity/authorization.ts` — add active reminder keys to admin seed only where appropriate; owner receives all keys automatically.
- `src/server/http.ts` — register thin `/api/receivable-reminders*` routes.
- `src/client/auth.ts`, `src/client/App.tsx`, `src/client/types.ts`, `src/client/styles.css` — module navigation/type/style integration.
- `package.json` — optional script alias for reminder CLI if needed.

## Task 1: Schema and permission contract

**Files:**
- Modify `src/db/schema.ts`
- Modify `src/identity/permission-registry.ts`
- Modify `src/identity/authorization.ts`
- Test: `tests/permission-coverage.test.ts`, `tests/identity-schema.test.ts`, new `tests/receivable-reminders-store.test.ts`

**Interfaces:**
- Produces tables: `receivable_reminder_configs`, `receivable_reminder_recipients`, `receivable_reminder_recipient_locations`, `receivable_reminder_pairing_codes`, `receivable_reminder_snoozes`, `receivable_followups`, `receivable_reminder_deliveries`, `receivable_reminder_outbox_items`, `receivable_reminder_runs`.
- Produces active keys: `piutang.reminder.view`, `piutang.reminder.configure`, `piutang.reminder.manage_recipients`, `piutang.followup.create`.
- Produces reserved keys: `piutang.payment.create`, `customer.credit_hold.write`.

- [ ] Write failing migration test: schema v7 exists; unique outbox key rejects duplicate `(tenant_id,location_id,invoice_id,bucket,business_date,recipient_id,channel)`.
- [ ] Implement migration v7 and registry entries.
- [ ] Run focused tests green; commit.

## Task 2: Pure reminder engine

**Files:**
- Create `src/receivable-reminders/types.ts`
- Create `src/receivable-reminders/engine.ts`
- Test: `tests/receivable-reminders-engine.test.ts`

**Interfaces:**
- `bucketForDate(dueDate: string, businessDate: string): 'h7'|'h1'|'due_today'|'overdue'|'none'`
- `buildDigest(input: DigestInput): ReminderDigest`
- `renderDigestMessage(digest: ReminderDigest, mode: 'ringkas'|'detail'): string`

- [ ] Write failing tests for H-7/H-1/due-today/overdue boundaries, zero/void exclusion, snooze suppression, bucket amounts/counts, priority customer ordering, ringkas privacy, detail opt-in, and “per data aplikasi pukul HH:mm”.
- [ ] Implement pure engine.
- [ ] Run focused tests green; commit.

## Task 3: SQLite store and service behavior

**Files:**
- Create `src/receivable-reminders/store.ts`
- Create `src/receivable-reminders/service.ts`
- Test: `tests/receivable-reminders-store.test.ts`

**Interfaces:**
- `readInAppDigest(db, actor, now?)`
- `upsertReminderConfig(db, actor, input)`
- `createRecipient(db, actor, input)`, `revokeRecipient(db, actor, id)`
- `snoozeReminderTarget(db, actor, input)`
- `recordFollowUp(db, actor, input)`
- `runExternalReminderDelivery(db, input, sender?)`

- [ ] Write failing tests for missing open-items contract, scoped location filtering, config validation, recipient location scope, audit rows, snooze/follow-up persistence, logical dedupe, pre-send revalidation to `skipped_paid`, and run status persistence.
- [ ] Implement store/service minimal to pass.
- [ ] Run focused tests green; commit.

## Task 4: HTTP API and permission enforcement

**Files:**
- Modify `src/server/http.ts`
- Modify `src/identity/permission-registry.ts` routes if needed
- Test: `tests/receivable-reminders-http.test.ts`

**Interfaces:**
- `GET /api/receivable-reminders/digest` → `piutang.reminder.view`
- `GET/PATCH /api/receivable-reminders/config` → `piutang.reminder.configure` for writes; view may read sanitized effective config
- `GET/POST /api/receivable-reminders/recipients`, `POST /api/receivable-reminders/recipients/:id/revoke` → manage recipients
- `POST /api/receivable-reminders/snoozes` → view or configure decision documented in implementation
- `POST /api/receivable-reminders/followups` → `piutang.followup.create`
- `POST /api/receivable-reminders/run` → configure/admin-triggered manual run

- [ ] Write failing HTTP tests for unauthenticated/forbidden denial, CSRF mutation protection, location-scope filtering, validation envelope, and successful digest/config/snooze/follow-up flows using a test-provided open-items view.
- [ ] Implement thin handlers and route registration.
- [ ] Run focused tests green; commit.

## Task 5: Client digest and admin UI

**Files:**
- Create `src/client/reminder-api.ts`
- Create `src/client/screens/reminder-model.ts`
- Create `src/client/screens/ReminderScreen.tsx`
- Modify `src/client/auth.ts`, `src/client/App.tsx`, `src/client/types.ts`, `src/client/styles.css`
- Test: `tests/client-reminder-model.test.ts` plus existing client accessibility/model tests

**Interfaces:**
- Hash route `#/piutang-reminder`; visible with `piutang.reminder.view`.
- Digest states: loading, source unavailable, empty, populated, error.
- Admin controls hidden by permission but server remains authority.

- [ ] Write failing client model tests for module visibility, digest grouping labels, source-unavailable copy, and permission-gated actions.
- [ ] Implement model/API/screen in existing dense operational style.
- [ ] Run focused tests/typecheck green; commit.
- [ ] Perform frontend-ui-engineering and anti-slop review against rendered structure/states; fix findings before commit or in a follow-up commit.

## Task 6: Scheduler CLI and Telegram adapter seam

**Files:**
- Create `src/receivable-reminders/telegram.ts`
- Create `src/receivable-reminders/cli.ts`
- Modify `package.json` only if a script alias improves operability
- Test: `tests/receivable-reminders-store.test.ts` or new focused CLI/adapter tests

**Interfaces:**
- `sendTelegramMessage({ token, chatId, text }, fetchImpl?)`
- CLI: `node src/receivable-reminders/cli.ts --daily --db <path>`; exit 0 when source unavailable/no work, nonzero on unexpected failure, prints machine-readable summary.

- [ ] Write failing tests for Telegram payload/error handling and scheduler no-source/no-dedupe behavior without network.
- [ ] Implement adapter/CLI.
- [ ] Run focused tests green; commit.

## Task 7: Final verification, review, report

- [ ] Run `npm run verify` fully.
- [ ] Run build if verification does not cover Vite production compile.
- [ ] Perform code-review-and-quality review of the complete branch diff.
- [ ] Produce final report: commits, file classification, completed/deferred capabilities, permission/config surface, interpretation decisions/owner questions, and expected accounting-core integration conflicts.

## Self-Review Notes

Spec coverage intentionally excludes actual payment posting, hold/unhold behavior, customer-facing messages, email delivery, Windows service installation, and Telegram pairing token custody. Those are either prerequisites owned by other modules or explicitly deferred design decisions. No placeholder implementation may masquerade as those capabilities.
