# Technical Decisions

## Application Stack

- Decision: use MongoDB/Mongoose, Express, React/Vite, and Node.js as the product prompt specifies; use TypeScript for application code.
- Rationale: the request explicitly selects MERN, while no app stack or starter code exists in the repository.
- Consequence: create a small application foundation rather than replacing an existing implementation; add dependencies only as manifests are introduced.

## Authentication

- Decision: use bcrypt password hashes and short-lived access JWTs with refresh-session rotation in secure HttpOnly cookies.
- Decision: create Admin accounts only through a controlled seed/setup flow; expose no public registration endpoint.
- Rationale: meets the prompt's authentication and account-control requirements while avoiding browser-accessible refresh tokens.

## Frontend Direction

- Decision: use a refined, modern B2B SaaS interface with a restrained navy/neutral palette, accessible controls, and responsive layouts.
- User confirmation: no external brand reference is available; proceed with this direction.
- Consequence: keep the interface operational and document-focused rather than importing a marketing template or external brand assets.

## Bill Deletion

- Decision: permanent bill deletion removes the bill and all saved versions, while retaining an audit event describing the deletion.
- Rationale: let Clients fully remove unwanted bills from their workspace when explicitly confirmed.
- Consequence: the operation cannot be undone, the deleted bill's invoice number is no longer reserved by the bill record, and the confirmed action is available from the routed bill list.

## Bill Preview and PDF Layout

- Decision: render the bill editor's review preview with the same server PDF renderer and prepared snapshot used by generated bills; preview requests do not persist a bill.
- Rationale: prevent differences in bill details and layout between the review screen and final PDF.
- Consequence: the review screen displays the generated-format PDF directly; item tables use available page space, taxes follow the selected tax mode, reverse-charge details are shown when enabled, and signature preferences produce a designated signing area.

## Tax-Invoice Template and Bank Data

- Decision: use the supplied Mahadev Polymers tax-invoice PDF as the fixed visual layout for every Client, with each Client's profile, GST registration, buyer, tax, and bank values substituted into the shared structure.
- Rationale: the template is a measured invoice contract and must remain identical between preview and final PDF while avoiding Mahadev-specific values in other Client accounts.
- Consequence: Company bank details are stored in the Client profile, mandatory during first-time setup/legacy re-onboarding, shown in settings, and preserved in immutable bill snapshots.

- Decision: keep a fixed six-row item grid for normal single-page bills and fill only populated item rows first.
- Rationale: the supplied template reserves a measured table pattern even for short invoices; fixed blank rows prevent excessive gaps and preserve a consistent footer position.

## Shared Instructions

- `AGENTS.md` remains the source of truth; agent adapters stay thin to reduce instruction drift.
- Portable skills use `.agents/skills/<skill-name>/SKILL.md`; load only skills relevant to the active work.
- Project memory remains Markdown under `.ai/` for portability and reviewability.
