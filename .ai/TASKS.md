# Tasks

## Completed

- Establish and verify the Express/Mongoose authentication and role-authorization foundation.
- Implement Admin-managed Client creation, search/details/edit, password reset, freeze, and unfreeze workflows.
- Implement Client profile, onboarding completion, contacts, addresses, GST registrations, logo, and invoice preferences.
- Implement Client-scoped buyer management and audit history.
- Implement bill calculations, financial-year numbering, immutable snapshots/versioning, PDF preview/download, print-event recording, and Client dashboard.
- Implement the React login, role-aware Admin and Client workspaces, onboarding/settings, buyer management, and activity views.
- Implement the bill editor, authoritative preview, version history, PDF preview/download, and print workflow.
- Make bill review PDFs match generated PDFs; improve item-table spacing and signature layout, and cover new/edit PDF previews with integration tests.
- Implement audited permanent deletion of bills and saved versions in the routed bill-list UI.
- Document API/client setup, Vite proxy, and the current implementation in the README and development log.
- Verify core API behavior using unit tests and MongoDB-backed integration tests.
- Verify live browser bill generation, versioned editing, PDF delivery, and print-event audit logging against an isolated development database.
- Implement client-side access-token refresh/retry and verify buyer-address snapshots serialize as plain data.
- Rework bill PDFs and previews to the supplied tax-invoice template and add required per-client bank details.

## Active

- Review deployment configuration and verify secure cookie/API-origin behavior in the target hosting setup.
- Verify actual browser print-dialog behavior and route-by-route responsive behavior.

## Pending

- Verify production API/client hosting configuration.
- Add automated frontend end-to-end tests if a client test runner is adopted.

## Constraints

- Keep exactly two roles and no public registration.
- Never derive Client ownership from request-supplied IDs.
- Preserve historical bill snapshots when profile data changes.
- Keep bill layout faithful to the supplied blank reference without claiming legal compliance.
