# Kasir Payment + Drawer Session Implementation Plan

> Inline execution with executing-plans. TDD red-green-refactor for every behavior.

**Goal:** Kasir can post an atomic multi-line sale with split payments, combined change calculation, configurable payment channels/banks, and drawer sessions closed by physical count.

**Architecture:** SQLite schema v5 adds configurable payment channels, banks, immutable sale document/payment allocations, and cash sessions. A sale-document posting service composes existing movement posting semantics atomically. React Kasir screen gets dense payment rows plus drawer controls.

## Assumptions to review at owner gate

1. Change is physically paid from the cash drawer. Therefore expected drawer cash = opening float + cash allocations - total change.
2. One open drawer session per location+device. Cashier identity is recorded on the session and sale.
3. Payment channels are seeded as editable master data: `cash`, `qris`, `transfer_debit`; QRIS is first-class and has no integration.
4. Non-cash allocations require a settlement bank/e-money row. Cash does not.
5. Payment allocation amounts are gross tendered amounts; overpayment becomes combined change.
6. Attachments are not in this slice, as recommended in spec.
7. Drawer-closing actor is stored separately (`closed_by`); V1 shell submits the session cashier as the default closer until evidence requires a different closer.
8. V1 shell exposes a working-location selector, while device identity remains the fixed `client-shell` until auth/device modeling exists.
9. Payment refund/reversal is not modeled here because refund channels can differ from tender channels; existing inventory reversal must not be treated as automatic money refund.

## Tasks

1. Schema + payment/domain service TDD: banks/channels, atomic sale document, allocations, validation, idempotency, document refs.
2. Drawer service TDD: open, close requires counted cash, expected/counted/difference calculation, duplicate-open rejection.
3. HTTP/read-model TDD: bootstrap banks/channels/current session, bank create, sale endpoint, session endpoints.
4. Client model TDD: payment totals, shortage/change, row validation.
5. Kasir UI: multi-row payment panel, drawer open/close controls, bank add, dense anti-slop presentation.
6. End-to-end verification + screenshots + commit/push.
