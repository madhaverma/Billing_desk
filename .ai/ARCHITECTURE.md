# Architecture

## Application

- `client/`: React/Vite browser application with HttpOnly-cookie API access, protected role routes, responsive workspaces, and bill-editor/PDF workflows.
- `server/src/app.ts`: Express middleware, CORS/origin protection, health endpoint, and API route mounting.
- `server/src/routes/auth.ts`: login, current identity, refresh rotation, and logout.
- `server/src/routes/admin.ts`: Admin overview and Client account lifecycle operations.
- `server/src/routes/client/`: Client profile/onboarding, buyers, bills/version history/PDF/print, and dashboard routes.
- `server/src/routes/audit.ts`: role-scoped audit history.
- `server/src/models/`: User, Client, RefreshSession, AuditLog, Buyer, Bill, BillVersion, and BillCounter persistence.
- `server/src/domain/`: validated bill input and decimal-safe calculations.
- `server/src/services/`: bill snapshot preparation, atomic numbering, dashboard aggregation, and PDF rendering.
- `server/src/security/`: bcrypt password handling, JWT signing/verification, token hashing, and cookie options.
- `server/src/scripts/seed-admin.ts`: controlled first-Admin setup; there is no public registration route.
- MongoDB stores account data and client-owned records; all client resource queries are scoped from the authenticated identity.
- Authentication and access policy are enforced by the API; the frontend route guards are UX only.

The API and React application are implemented. The browser build, backend unit/integration suites, and responsive smoke checks pass; live API/browser and deployment checks remain.

## Repository Tooling

- `AGENTS.md`: shared repository instructions.
- Agent adapters and `.agents/skills/`: agent-specific entry points and portable specialist guidance.
- `.ai/`: persistent project context and handoff state.
- `scripts/validate.ps1`: dependency-free structural validation.
- `vendor/licenses/`: external skill license copies.

## Data Flow

The browser sends authenticated API requests with credentials enabled; access and refresh tokens remain in secure HttpOnly cookies. Vite proxies `/api` to the local Express server during development. The API resolves the database-backed user and role, derives the Client ID from that identity, validates input, and scopes every client-owned query. Bill previews use server calculations without persisting a bill. Persistent audit records capture meaningful actions without secrets. External skill sources remain separate vendor material and are identified by commit in version metadata.
