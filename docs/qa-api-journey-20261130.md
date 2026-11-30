# QA API journey continuation — 2026-11-30

Release remains **NO-GO**. These results are isolated, in-process Django API
integration tests on the proposed correction stack. They do not exercise the
live browser, real HTTP transport, mobile layout or production deployment.

Base: PR38, `c053c74808cd73d13dd859605b0d0cd631be7615`.

## Newly verified journeys

| Scenario | Result after correction | Evidence |
|---|---|---|
| Cash after kitchen handover | PASS | Cashier preview/checkout; kitchen preparing/ready/done; manager close blocked until payment; cashier settles; manager closes table |
| Fiscal/receipt/ledger reconciliation | PASS, within cash journey | Menu 1000 + service 50 + tax 105 = total 1155; cash tender 1200, change 45; expected cash 1155; counted 1155, difference 0; sales report reconciles |
| Item split after handover | PASS | Two 1155 shares, CASH and manual POS; order COMPLETED/PAID; table FREE; only CASH enters cash ledger |
| JWT role and tenant enforcement | PASS | Cashier register creation 403; kitchen checkout 403; foreign-business order hidden/denied; legitimate scoped list excludes it |
| Checkout retry | PASS | Same idempotency key returns one order, ticket and active table session |
| Short settlement | PASS | Cash 1000 against 1155 returns 400; order remains UNPAID; no cash movement; table closure remains 409 |
| Kitchen permission denial, empty/populated queues | PASS | Unprivileged cashier list returns explicit 403; prior behavior was 200/[] |
| Authorized empty kitchen queue | PASS | Kitchen user receives 200/[] |
| Explicit module disablement | PASS | Even OWNER receives 403 if KITCHEN_DISPLAY is disabled |

Eight test methods cover these journeys in
`backend/apps/core/tests_api_journey_qa.py`. Four user roles log in through
`POST /api/token/`; fixture passwords/tokens are synthetic and never production
credentials. Notifications are mocked, providers disabled, and the test database
is created/destroyed by Django.

## FQ-22 correction gap found

The prior frontend correction (#37) hides the empty explanation when a request
fails. But the server still returned successful 200/[] to a user lacking
`kitchen.view`, so the UI had no failure to show. Three tests failed before the
server correction, including an existing ticket and explicit module disablement.
The five other journeys/controls passed.

`KitchenTicketVS.list` now checks the effective `kitchen.view` permission before
serializing the list and returns a readable Persian 403. Authorized queues still
use existing tenant/branch scoping. No schema migration or deployment change is
needed. The frontend behavior already proposed in #37 can now display the denial.

## Reproduction command

Use an isolated test database, with external providers disabled, from `backend/`:

```sh
DJANGO_ENV_FILE=/tmp/cafino-no-env \
DATABASE_URL=sqlite:////tmp/cafino-isolated-journey.sqlite3 \
DJANGO_SECURE_SSL_REDIRECT=0 PARSGREEN_OTP_ENABLED=0 \
python manage.py test apps.core.tests_api_journey_qa --verbosity 2
```

Targeted local outcome: **8 passed**. Full regression and PostgreSQL CI outcomes
are recorded in the pull request once verified. SQLite cannot verify the
PostgreSQL-specific concurrency test.

## Live browser state remains outstanding

Cloud-browser control was unavailable; the Browser extension route also lacked
the originating browser context. No fresh live handover/payment was performed.
The last observed live fixture remains: business Cafino QA, branch
QA-1130-Branch, table QA-1130-A, product QA-1130-Product, displayed order number 1,
READY and UNPAID. Do not assume that its current state still matches this note.
The Library browser matrix remains separate from these API outcomes.

No production code/data changes, merge, deployment, real payment, SMS/email,
refund or physical print were performed during this continuation.
