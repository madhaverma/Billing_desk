# Client Billing Platform

A multi-client bill generation and management platform for businesses. Admins manage Client accounts; each Client company manages its profile, buyers, bills, and bill history.

The application uses the MERN stack (MongoDB, Express, React, Node.js) with TypeScript. The repository initially contained only the shared AI-development instructions and tooling, not an existing MERN application. Local implementation and integration checks are complete; production hosting and native print verification remain open.

This is not a GST compliance or government filing platform. The fixed bill layout follows the saved references under [`docs/references/`](docs/references/).

## Product scope and implementation status

See [`.ai/PROJECT.md`](.ai/PROJECT.md) for product requirements, [`.ai/CURRENT.md`](.ai/CURRENT.md) for status, and [`docs/DEVELOPMENT_LOG.md`](docs/DEVELOPMENT_LOG.md) for dated implementation notes.

## Supported Agents

| Agent | Repository mechanism | Status |
|---|---|---|
| OpenAI Codex | `AGENTS.md`; `.agents/skills/` | Portable |
| Claude Code | `CLAUDE.md`; project skill discovery | Adapter |
| GitHub Copilot | `.github/copilot-instructions.md` | Adapter |
| Gemini CLI | `GEMINI.md`; `.agents/skills/` | Adapter |
| Cursor | `.cursor/rules/`; `.agents/skills/` | Adapter |
| Windsurf | `.windsurf/rules/`; `.agents/skills/` | Adapter |
| OpenCode | `AGENTS.md`; Agent Skills convention | Portable |

Official sources:

- [Codex AGENTS.md](https://developers.openai.com/codex/guides/agents-md/)
- [Codex skills](https://developers.openai.com/codex/skills/)
- [Claude Code memory](https://code.claude.com/docs/en/memory)
- [Claude Agent Skills](https://docs.anthropic.com/en/docs/agents-and-tools/agent-skills/overview)
- [GitHub Copilot instructions](https://docs.github.com/en/copilot/concepts/response-customization)
- [Gemini CLI GEMINI.md](https://geminicli.com/docs/get-started/gemini-md/)
- [OpenCode rules](https://opencode.ai/docs/rules/)
- [OpenCode skills](https://opencode.ai/docs/skills/)
- [Cursor rules](https://cursor.com/docs/context/rules)
- [Windsurf rules](https://docs.windsurf.com/windsurf/cascade/memories)

## Development

Read [AGENTS.md](AGENTS.md) and the relevant `.ai/` project memory before making changes. Implement in small, verifiable increments and record meaningful milestones in [`docs/DEVELOPMENT_LOG.md`](docs/DEVELOPMENT_LOG.md).

The blank and completed bill layout references are [`blank-bill-reference.jpeg`](docs/references/blank-bill-reference.jpeg) and [`completed-bill-reference.jpeg`](docs/references/completed-bill-reference.jpeg).

### API setup

Requirements: Node.js 22+ and a reachable MongoDB instance.

```powershell
Set-Location server
Copy-Item .env.example .env
# Set distinct random ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET values,
# MongoDB connection details, and one-time Admin seed credentials in .env.
npm install
npm run seed:admin
npm run dev
```

The server API currently provides:

- `/api/auth`: login, refresh, logout, current identity, and Client password changes. Newly created and reset Client accounts must replace the Admin-issued temporary password at first sign-in.
- `/api/admin`: Client account creation, search/list, details, editing, password reset, and freeze/unfreeze.
- `/api/client/profile`: company profile, onboarding, logo, and bill preferences.
- `/api/client/buyers`: Client-scoped buyer management.
- `/api/client/bills`: server-calculated bill previews, generation, search, edits/version history, and PDF preview/download. Editor previews use the same PDF renderer as generated bills without saving a bill; print-event recording and audited permanent deletion of bills and their versions are also supported.
- `/api/client/dashboard`: Client summary and recent activity.
- `/api/audit`: role-scoped audit history.

Public signup is not implemented. The React application uses the API through HttpOnly-cookie requests; browser roles are used only for navigation and never establish server authorization.

### Client setup

Run the API and frontend in separate terminals. The Vite development server proxies `/api` requests to `http://localhost:4000`.

```powershell
Set-Location client
npm install
npm run dev
```

Open `http://localhost:5173`. To create the initial Admin, configure the server environment and run `npm run seed:admin` from `server/`. The Admin then creates Client accounts; there is no public signup.

Create a production client bundle with:

```powershell
Set-Location client
npm run build
```

### Vercel deployment

The repository root is the Vercel project root. The root npm workspace installs both the client and server dependencies. `vercel.json` builds the Vite client into `client/dist`, while `api/[...path].ts` serves all `/api/*` requests through the Express API. Frontend routes fall back to `index.html`.

Configure these values in Vercel for the Production environment:

- `NODE_ENV=production`
- `MONGODB_URI` — the production MongoDB connection string
- `APP_ORIGIN` — the exact deployed origin, such as `https://billing.example.com`, with no path or trailing slash
- `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET` — distinct random secrets of at least 32 characters

Do not add the local `.env` file or one-time `ADMIN_*` seed credentials to the deployment. Use a separate database and secrets for Preview deployments. The frontend and API share one Vercel origin so the HttpOnly authentication cookies remain same-site.

Run server checks from `server/`:

```powershell
npm run build
npm run typecheck
npm test
```

To run MongoDB-backed integration tests, set `MONGODB_TEST_URI` to a development-only MongoDB instance. Tests create and drop a unique temporary database; never point this variable at production.

```powershell
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017"
npm run test:integration
```

## Memory Workflow

- Read relevant `.ai/` files before work.
- Update memory after meaningful architectural or implementation changes.
- Never invent completed work or store secrets.
- Treat code and configuration as authoritative.

Use these files:

- [.ai/PROJECT.md](.ai/PROJECT.md) — approved project scope and stack
- [.ai/CURRENT.md](.ai/CURRENT.md) — current status and next steps
- [.ai/DECISIONS.md](.ai/DECISIONS.md) — technical decisions
- [.ai/ARCHITECTURE.md](.ai/ARCHITECTURE.md) — components and data flow
- [.ai/TASKS.md](.ai/TASKS.md) — work and milestones
- [.ai/agents/README.md](.ai/agents/README.md) — ownership and collaboration
- [.ai/agents/HANDOFF.md](.ai/agents/HANDOFF.md) — integration handoff

## Skills

Portable skills are stored in `.agents/skills/<skill-name>/SKILL.md`. The registry is [.agents/skills/README.md](.agents/skills/README.md).

List installed entry points:

```powershell
Get-ChildItem .agents\skills -Filter SKILL.md -Recurse
```

## Boilerplate verification

Run the repository structural check:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/validate.ps1
```

## External Skill Updates

Review external skill sources before updating. Source URLs, license copies, and reviewed commits are recorded in [EXTERNAL_SKILL_VERSIONS.txt](EXTERNAL_SKILL_VERSIONS.txt) and [docs/external-skills.md](docs/external-skills.md).

## Repository Structure

```text
AGENTS.md
CLAUDE.md
GEMINI.md
client/                  # React/Vite application
server/                  # Express/Mongoose API
.agents/skills/
.ai/
.github/copilot-instructions.md
.cursor/rules/
.windsurf/rules/
docs/
scripts/
vendor/licenses/
```
