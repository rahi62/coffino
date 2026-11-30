# Cafino QA remediation tracker — 2026-11-29

Release decision: **NO-GO**.

This file separates proposed code fixes from release acceptance. `Implemented`
means the fix and regression tests exist in an **unmerged PR**, not that the
production deployment has changed or the full browser flow has passed.

Reference main: `56745ca5f4d4e16a11c47d195e07ce32beadf045`.
Baseline: `Cafino-QA-expanded-2026-10-18.md`, version 11 (observations through
20 October; handoff note on 27 October). The separate 28 October continuation
matrix was not available here, so its scenario counts are not rewritten.

## Original findings

| Finding | Priority | Code status | Location / remaining acceptance |
|---|---|---|---|
| FQ-01 — payment after kitchen handover | P1 | Implemented, #33 | Regular/split settlement regression passes; full dining/table browser retest remains |
| QA-02-R — second active branch with MULTI_BRANCH off | P1 | Implemented, #35 | Create/activation rejected; first branch and edits preserved |
| FQ-02 — silent table close failure | P2 | Implemented, #34 | Error feedback; mounted browser retest remains |
| FQ-03 — inactive product selectable in POS | P2 | Implemented, #36 | Request available products and exclude inactive responses from the sale catalog |
| FQ-04 — transfer drops discount | P2 | Implemented, final-code PR | Disclose removal/recalculation before transfer; explicit client confirmation and server-side boolean guard before any mutation |
| FQ-05 — stale expected cash before shift close | P2 | Implemented, final-code PR | Compute open-shift API balance from ledger using same close calculation; fetch current balance before opening close dialog; closed snapshots retained |
| FQ-06 — cashier navigation reloads document | P2 | Implemented, final-code PR | Next.js Link for settings operational links to cashier, tables and operations; mounted navigation acceptance remains |
| FQ-07 — localized delivery fee rejected | P2 | Implemented, #36 | Normalize Persian/Arabic product prices and delivery inputs before submission; reject malformed/negative values |
| FQ-08 — reversed report dates | P3 | Implemented, final-code PR | Client rejects inverted range; API returns 400 for reversed/malformed dates; equal-day range supported |
| FQ-09 — SaaS/local runtime mismatch | P1 | Deployment blocked | Inspect/repair deployment configuration with explicit authorization |
| FQ-10 — negative product price | P2 | Implemented, #36 | Reject negative prices in create/PATCH and client input; preserve zero prices |
| FQ-11 — indistinguishable audit labels | P2 | Implemented, #35 | Stable readable labels for emitted audit events |
| FQ-12 — category rename stale in product list | P3 | Implemented, #36 | Update cached category labels immediately after rename |
| FQ-13 — delivery fee absent from receipt | P2 | Implemented, #33 | Generated HTML tested; actual browser PDF retest remains |
| FQ-14 — bank-account API missing | P1 | Implemented, #33/#36 | Tenant-scoped API, expense account persistence and POS active-account loading |
| FQ-15 — recipe edits alter historical COGS | P1 | Implemented, #33 | Saved zero/nonzero costs remain historical; missing historical costs are not reconstructed |
| FQ-16 — seated reservation not completed | P2 | Implemented, #35 | Complete reservation linked to the closed session, including transferred sessions |
| FQ-17 — generic production shortage error | P2 | Implemented, final-code PR | Structured shortage code with material name, required and available amounts; localized rendering allows Latin names without exposing technical errors |
| FQ-18 — count branch missing / silent errors | P1 | Implemented, #34 | Explicit branch and preserved input for inventory/lot counts; daily-close branch also explicit |
| FQ-19 — stale waste success after failure | P2 | Implemented, feedback PR | Clear previous success before save, catch failure and preserve form; distinguish committed save from refresh failure |
| FQ-20 — stale/generic cashier discount error | P2 | Implemented, final-code PR | Explicit manager-approval code/message; every recalculation clears previous error and price preview |
| FQ-21 — cancelling void reason does not stop flow | P3 | Implemented, #35 | Cancel returns before confirmation/API |
| FQ-22 — unauthorized KDS resembles empty queue | P3 | Implemented, #37 + access-contract PR | #37 fixes rendering on error; access-contract PR adds missing server-side 403. Prior server response 200/empty defeated the client fix. |
| FQ-23 — cashier sees unauthorized register creation | P2 | Implemented, feedback PR | Use effective settings.manage from API; hide create control/dialog and guard action; fail closed during refresh |
| FQ-24 — QR joins menu/table from different branches | P2 | Implemented, #35 | Match menu using read-only table branch; fail before token creation when unavailable |
| FQ-25 — public order errors invisible after load | P1 | Implemented, #34 | Error shown in fixed checkout tray; browser retest remains |
| FQ-26 — technical English public-menu error | P2 | Implemented, #34 | Persian fallback for technical/non-JSON failures |
| FQ-27 — recovery field label/placeholder | P3 | Implemented, feedback PR | Persistent associated Persian label, Persian placeholder and username autocomplete |
| FQ-28 — Persian daily-close digits rejected | P2 | Implemented, #33/#34 | Normalize digits and submit explicit branch |
| FQ-29 — campaign reversed dates accepted | P2 | Implemented, #33 | Create/PATCH validation |
| FQ-30 — DONE + READY order remains CONFIRMED | P1 | Implemented, #33 | Mixed kitchen state regression |

Of these 31 original findings, **30 have proposed code fixes and 1 remains
open**, including the deployment configuration finding. This is not a count of
browser-accepted or production-resolved findings.

The feedback PR is #37 (`fix/qa-operational-feedback-20261129`), stacked on #36.
The final-code PR is branch `fix/qa-cash-transfer-errors-20261129`, stacked on #37.
Its regression suite exercises actual page actions with simulated I/O and React
server rendering; it does not count as browser/mobile acceptance.

## Final-code regression evidence

- New backend API cases reproduce stale balances, silently reset discounts,
  missing domain error codes and malformed/reversed dates. Confirmed transfer,
  stored closed balance and same-day reports are controls.
- Open shift reads do not modify the stored snapshot; closing still records
  the balance calculated from the ledger. The close dialog requires a fresh read.
- The established transfer policy still removes both order-level discounts and
  recalculates fiscal totals. The change makes that consequence explicit and
  requires a real boolean confirmation at the API before writes.
- Frontend action/render tests simulate I/O. No mounted browser, mobile, RTL,
  actual print/PDF or deployed-version acceptance is claimed by these tests.

## Additional continuation findings

- Invalid 150% manager discount approval returning HTTP 500: implemented in #33.
- Negative/nonfinite/fractional counted cash: validation implemented in #33.
- Browser receipt tax/service omissions: generated HTML fixed in #33;
  actual saved PDF/native print acceptance remains pending.
- Production health/bootstrap HTTP 400: unresolved deployment observation;
  do not infer that CI container health repaired the deployed environment.
- Deployed SHA: still unverified. Main/PR CI does not identify a deployed image.

## Release acceptance still required

1. Resolve remaining findings in the features enabled for release; record any
   deliberately deferred feature and enforce its disablement in UI and API.
2. Review and merge the dependent PRs only with owner authorization, then test
   the resulting exact commit rather than assuming stacked checks are enough.
3. Use an isolated PostgreSQL staging environment matching the intended runtime.
4. Run mounted desktop/mobile/RTL flows as owner, manager and cashier; include
   order → kitchen → payment/split → table close, reports and real browser PDF.
5. Verify backup/restore and rollback in isolation, deployment SHA and health.
6. Keep payment/SMS/email providers mocked. No real transaction, message or
   physical print is authorized by this tracker.

The cloud browser's attempt to reach the local server was refused and then
rejected by browser URL policy during the previous batch. No alternate browser
surface or other workaround was used. Local page-action/React rendering tests
are not recorded as mounted-browser or mobile passes.

## 2026-11-30 API journey continuation

Branch `fix/qa-kitchen-access-contract-20261130`, based on #38, adds JWT-authenticated
API integration journeys for owner, manager, cashier and kitchen roles. The
pre-fix suite had five passes and three failures: unauthorized kitchen reads
returned 200/empty, including after explicit module disablement. The dedicated
list guard now returns a readable 403 while authorized empty queues remain 200.

Journeys include cash/split settlement after kitchen handover, closing the table,
receipt tax/service/change amounts, cash-shift reconciliation, a sales report,
checkout retry idempotency, short-payment rollback, role denials and tenant scope.
These are isolated Django API tests, not browser acceptance or production writes.
The live QA order remains at its last observed READY/UNPAID state; browser control
was unavailable in this continuation and no live handover/payment was performed.
