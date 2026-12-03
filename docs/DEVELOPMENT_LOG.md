# Development Log

Implementation notes for the Client Billing Platform. Add a dated entry for each meaningful implementation or verification milestone; keep credentials and token values out of this log.

## 2026-12-03 — Audited bill deletion

- Added a confirmed hard-delete action to bill history. Deletion permanently removes the bill and its saved versions while recording a Client-scoped audit event.
- Wired the action into the bill-list component used by `/app/bills`, so the deployed route displays the delete control.
- Added MongoDB integration assertions for deletion, cross-Client authorization, removed bill versions, inaccessible deleted bill/PDF routes, and dashboard totals.

## 2026-12-03 — Match bill review preview to generated PDF

- Replaced the editor's separate HTML invoice preview with a transient PDF preview; both new bills and edits use the same prepared snapshot and PDF renderer as generated bills.
- Added authenticated PDF preview endpoints for new bills and issued-bill edits without persisting preview requests.
- Expanded short-bill item tables into available page space, adjusted numeric column widths/alignment, and added a visible signature box and signing line.
- Made PDF tax rows follow the selected tax mode and added the reverse-charge details shown for applicable bills.
- Added PDF layout and API integration coverage. Verified client/server builds, server typecheck, 18 server tests, and the MongoDB integration test; visually inspected a generated-format PDF.

## 2026-11-20 — Project initialization

- Read the product prompt, project instructions, README, and existing project memory.
- Confirmed the repository contains agent-development tooling but no `client/`, `server/`, or application dependency manifests; despite the prompt's reference to an existing MERN boilerplate, there is no app to extend.
- Selected the prompt's MERN direction and TypeScript for application code; implementation will be scaffolded incrementally.
- Opened both bill references. The available filenames end in `.jpeg`, although the prompt mentions `.jpg`.
- Updated project scope, architecture, task state, decisions, and handoff to reflect the selected product and implementation sequence.
- Added an initial server package with Mongoose models, authentication/session routes, Admin overview/client listing/freeze controls, a controlled Admin seed script, and focused security primitive tests.
- Updated vulnerable initial dependency ranges; the current `npm audit` reports zero vulnerabilities.
- Added and verified Admin role restrictions, freeze/unfreeze behavior, per-request frozen-account checks, refresh-session rotation/replay rejection, logout revocation, bcrypt 72-byte safeguards, and origin validation.
- `mongod` is not on PATH, but MongoDB is reachable on localhost:27017. The API integration test created and removed a uniquely named temporary database.
- Verified `npm run build`, `npm run typecheck`, `npm test` (3 suites, 9 tests, including MongoDB integration), `npm audit` (zero vulnerabilities), repository validation, and `git diff --check`.
- At this milestone the following work remained: Admin-managed Client creation/edit/reset, React UI, Client onboarding, buyers, bills, PDF/print, and the remaining product phases.

## 2026-11-20 — Client billing API milestone

- Implemented Admin-managed Client lifecycle operations, Client profile/onboarding and logo/preferences APIs, scoped buyer CRUD, and scoped audit-history access.
- Implemented decimal-safe bill calculations, financial-year invoice numbers allocated through atomic MongoDB counters, immutable bill snapshots and version history, filtered/paginated bill listing, and Client dashboard summaries.
- Added A4 PDF preview/download and print-event logging. Corrected summary-page pagination, long terms rendering, signature/stamp placement, grand-total text contrast, and added multi-page PDF coverage.
- Restricted uploaded bill logos to PNG/JPEG, which PDFKit can embed reliably. Added range validation for rounded grand totals.
- Extended integration coverage for concurrent invoice numbering, cross-Client bill isolation, profile/buyer snapshot immutability, bill edits and history, PDF preview/download, printing, and dashboard data.
- Verified `npm run build`, `npm run typecheck`, `npm test` (5 files, 15 tests, including MongoDB integration), and `scripts/validate.ps1`.
- Remaining: build the React frontend, run browser/responsive verification, and complete deployment-specific checks. The API milestone is not full product completion.

## 2026-11-20 — React billing workspace milestone

- Confirmed the UI direction with the user: refined modern B2B SaaS, with no external brand reference. Reopened and inspected both checked-in bill references before completing the client-side bill workflow.
- Added the React/Vite entry point, `/api` development proxy, login and role-aware routes, responsive navigation and theme controls, Admin account screens, Client onboarding/settings, buyer management, activity view, and dashboard.
- Implemented the bill list and editor, server-authoritative preview, bill creation/editing, immutable version selection, PDF preview/download, and print-event workflow. The preview includes saved company/buyer details, line items, charges, tax totals, amount in words, terms, stamp, and signature areas.
- Preserved the original buyer snapshot when editing a bill without changing its selected buyer; added this behavior to the MongoDB integration assertions.
- Fixed a narrow-screen bill-preview overflow discovered during browser checks. Sampled the Admin overview and Client dashboard at 375, 768, 1024, and 1440 CSS pixels, and the bill preview at 320, 375, 768, 1024, and 1440; no remaining horizontal page overflow was observed.
- Verified the client production build, server build and typecheck, 14 server tests (the database integration test is skipped by default without `MONGODB_TEST_URI`), and the dedicated MongoDB integration workflow (1 passed against a local development database).
- Live API-backed browser testing, real-browser PDF printing, and production hosting/environment verification remain open; the platform is implemented but not yet production-verified.

## 2026-11-20 — Session recovery and end-to-end billing verification

- Added a single-flight access-token refresh and retry to the client API wrapper so concurrent requests recover when the five-minute access token expires. Expired or revoked refresh sessions clear the signed-in user and return the user to login.
- Fixed buyer-address bill snapshots by converting the complete Mongoose buyer document to a plain object before copying its nested addresses. Integration assertions confirm the serialized addresses contain their fields without Mongoose parent-document internals.
- Verified the client production build, server build and typecheck, 14 server unit tests, the MongoDB integration test, and repository structural validation.
- Completed an authenticated browser flow through the isolated development workspace: reviewed a bill with the saved buyer address, generated `INV/2026-27/0001`, loaded its detail page, confirmed inline and attachment PDF responses, and recorded a version-specific print-initiation audit event.
- Edited the bill to create version 2 and confirmed version 1 retained its original quantity and total while version 2 produced the updated total.
- Actual operating-system/browser print-dialog behavior, exhaustive responsive checks on every route, and production hosting/environment verification remain open; no production readiness is claimed.
- Removed the temporary browser-test database and stopped the development client/API servers after verification.

## 2026-11-20 — Client temporary-password change

- Added a persisted password-change requirement for Admin-created and Admin-reset Client credentials while leaving Admin credentials and temporary-password generation unchanged.
- Added an authenticated Client password-change screen, route enforcement, 12-character minimum validation, audit logging, and server-side access blocking until a permanent password is set.
- Password changes preserve the active session and revoke other Client sessions. Clients can also change their password later from Company settings.
- Extended MongoDB integration coverage for first-login/reset requirements, blocked workspace access, invalid and successful password changes, session revocation, and permanent-password login.
- Verified the client production build, server build, 14 server unit tests, and the MongoDB integration test against a separate temporary database.

## 2026-11-20 — GSTIN in first-time company setup

- Removed Business description from first-time company setup and added an optional 15-character GSTIN field.
- Save the provided GSTIN as the Client's default GST registration, using the registered address state and its state code (or the GSTIN prefix when no code is entered).
- Verified client and server builds, 14 server unit tests, and MongoDB integration coverage for GST registration persistence.

## 2026-11-20 — Buyer details on bill creation

- Replaced the inline bill Buyer form's Buyer name, contact person, email, and phone fields with required Company name and a structured Billing address; GSTIN remains available.
- Required address line 1, city, and state in both the UI and bill API validation, and added coverage for missing and valid inline buyer addresses.
- Removed optional billing address line 2, area, and country inputs from the bill form.
- Verified client and server builds, 14 server unit tests, and the MongoDB integration test.

## 2026-11-20 — Simplified bill form layout

- Consolidated the bill details, Buyer, goods and services, tax and charges, and purchase/delivery details into one main card with clear section dividers and consistent spacing.
- Removed nested card borders from the Buyer address and line-item groups while preserving their labels and structure.
- Verified the client production build.

## 2026-11-20 — Draft bills and Financial-Year invoice numbers

- Completed draft creation, editing, resuming, and generation. Drafts remain unnumbered in the UI and do not allocate a Financial-Year counter until generation succeeds.
- Added generation-time validation, immutable version creation, draft-only API guards, and draft list/detail handling without exposing the internal placeholder bill key.
- Moved save-draft and review/generate actions into the bill page header; generated bills display their assigned invoice number and no longer show draft actions.
- Added integration coverage for incomplete drafts, no counter allocation on save or invalid generation, invoice numbering on generation, and independent Financial-Year numbering. Added draft-save activity labels.
- Verified client build, server build and typecheck, 14 server unit tests, and the MongoDB integration test against an isolated temporary database.

## 2026-11-20 — Unified bill charges

- Replaced the separate Freight, Packaging, and Insurance inputs with one Other charges amount.
- Updated bill validation, decimal-safe tax calculations, draft data, bill snapshots, and PDF totals to use the combined amount.
- Existing bill snapshots and saved drafts with the former separate fields remain editable/displayable; their amounts are combined when opened.
- Verified the client build, server build and typecheck, and server unit tests.

## 2026-11-20 — Single-page PDF for normal bills

- Fixed PDFKit's automatically created blank first page by explicitly disabling automatic first-page creation before adding the bill page.
- Moved the page number inside the configured bottom margin to prevent it from triggering an extra page.
- Added a regression test asserting a normal single-item bill PDF contains exactly one page; long bills retain multipage output instead of being clipped.
- Verified the server build and typecheck, 16 unit tests, and the MongoDB integration test.

## 2026-11-20 — Rename combined bill charge

- Renamed the combined charge to "Packaging / Insurance Charges" in the bill form, preview, and downloadable PDF.
- Verified the client build, server build and typecheck, and focused bill calculation and PDF tests.

## 2026-11-20 — Manual invoice number entry

- Added a required, blank-by-default Invoice No. field for new bills and drafts; the entered value is shown in previews and saved to the bill.
- Blocked generation when no number is entered and return a clear conflict when an invoice number is already in use.
- Removed obsolete automatic-prefix and starting-sequence controls from Bill preferences.
- Verified client and server builds, server typecheck and unit tests, and MongoDB integration coverage.

## 2026-11-20 — Remove reverse-charge form option

- Removed the "Reverse charge applies" checkbox from the bill editor. New bills retain the default of no reverse charge.
