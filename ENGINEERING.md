# Engineering Write-up

## Project Overview

**Oren Plant Data** is a Next.js 14 web application for a cement company's sustainability team. It allows:
- **Plant Data Owners** to submit monthly energy & production figures (coal, petcoke, diesel, grid electricity, clinker) for their assigned plants.
- **Reviewers** to approve or return submissions with comments.
- **Sustainability Heads** to view company-wide dashboards of approved CO₂ totals.

Stack: Next.js 14 (Pages Router) · tRPC 10 · Prisma 6 · Neon PostgreSQL · Vitest · Tailwind CSS 4 · Vercel.

---

## Architecture

```mermaid
flowchart TD
    A["Neon PostgreSQL\n(main branch = prod,\ntest branch = CI)"] -->|Prisma + pooler| B["tRPC Routers\n(src/server/api/routers/)"]
    B -->|type-safe API| C["Next.js Pages\n(src/pages/)"]
    C -->|SSR + client fetch| D["Vercel Edge\n(serverless)"]
    D -->|env vars injected| A
```

**Key layers:**
- `prisma/schema.prisma` – `MonthlySubmission`, `SubmissionItem`, `SubmissionEvent` models with status enum (`DRAFT → SUBMITTED → APPROVED / CHANGES_REQUESTED`).
- `src/server/services/` – business logic: upsert, TX options, role enforcement, CO₂ calculation.
- `src/server/helpers/changeLog.ts` – every mutation writes an audit row.
- `src/lib/factors.ts` / `units.ts` – shared emission factors (IPCC 2006 / CEA) and unit conversion; used by both client and server so totals are always consistent.
- `src/components/submissions/` – `SubmissionStatusBadge`, `FlagsAlert`, `SubmissionTimeline`, `CsvImportDialog`.

---

## Key Decisions

| Decision | Why |
|----------|-----|
| **Backend-first build order** (schema → services → tests → UI) | API contracts and DB schema had to be stable before the frontend could be wired; avoids rework when types change. |
| **Neon branching** (separate `test` branch from `prod`) | Tests create and delete their own rows; running them against `prod` would corrupt live data. The `.env.example` documents both URLs. |
| **Vitest over Jest** | Already configured in `vitest.config.ts`; native ESM support avoids transform overhead; faster cold starts. |
| **tRPC over REST** | Full end-to-end TypeScript inference from router → React Query hook; eliminates a manual OpenAPI layer. |
| **Shared `src/lib/` for factors and units** | CO₂ math must be identical on client (live preview) and server (stored totals); a single source of truth prevents drift. |
| **Soft-delete via status, not `DELETE`** | Reviewers need a full audit trail; deleting rows would break the `ChangeLog` foreign key chain. |
| **`DATABASE_URL` via env vars only** | Neon credentials must never appear in source; Vercel injects them at runtime. Local dev uses `.env` (git-ignored). |

---

## What Was Left Out / What Comes Next

| Item | Status | Notes |
|------|--------|-------|
| Real authentication (OAuth / SAML) | Skipped | Cookie-based user-switcher is sufficient for the assessment demo; production would use an IdP. |
| CSV bulk-upload to server | Partial | `CsvImportDialog` parses client-side and fills the form; direct server-side import endpoint not built. |
| Email notifications on status change | Not started | Would be a Neon Function + `SubmissionEvent` trigger. |
| Pagination on Review queue | Not started | Queue is small in demo data; a real deployment needs cursor-based pagination. |
| Automated CI pipeline | Not started | `npm test` and `npm run build` pass locally; a GitHub Actions workflow would run them on PR. |

---

## Incorrect-AI Example (concrete mistake, caught and fixed)

> [!NOTE] This example is taken directly from the session transcript (steps 350–387, UTC 13:30–13:36). It was the first real mistake the AI made that caused visible breakage and required explicit correction.

**What happened:** When creating `ENGINEERING.md` and `SESSION_LOG.txt`, the AI called `write_file` with the path `i:/ .NET/Oren/starter/ENGINEERING.md` — note the **space after the drive-letter colon** (`i:/ .NET` instead of `i:\.NET`). Both files were silently created in a sibling directory (`i:\ .NET\Oren\starter\`), not the actual project root (`i:\.NET\Oren\starter\`).

**Consequence:** `git add ENGINEERING.md SESSION_LOG.txt` failed with *"pathspec did not match any files"* on three consecutive attempts. The AI tried quoting the paths and re-running without understanding why they were absent.

**How it was caught (by the candidate):** The user reported "I don't see those 2 files" (step 358). The AI then ran `Get-ChildItem "i:\ .NET\Oren\starter"` (step 377) and saw the files listed — confirming they existed in the wrong place.

**Fix applied:** The candidate manually moved the files from `i:\ .NET\Oren\starter\` into the correct `i:\.NET\Oren\starter\` project root, staged, and committed them. The AI subsequently confirmed with `git status -s` returning clean output.

**Lesson:** The AI did not validate the write path against the working directory before writing, and did not notice the malformed path until the downstream `git add` failure forced an explicit directory listing.

---

## AI Tools Used

| Tool | Purpose |
|------|---------|
| **Antigravity (Gemini 4 Hydrogen)** | Full-session pair-programming: schema design, service layer, tRPC routers, UI components, Vitest tests, deployment guidance |
| **Neon skill (MCP)** | Provisioned Neon project, created `main` and `test` branches, injected `DATABASE_URL` / `DIRECT_URL` |
| **Prisma CLI** (AI-guided) | `db push`, `db seed`, `generate` — all run via `npm run db:*` scripts suggested by the AI |
| **Vitest** (AI-generated tests) | 15 tests across `tests/plant.test.ts` (4), `tests/emissions.test.ts` (6), `tests/units.test.ts` (3), and `tests/submission.test.ts` (2 — submission lifecycle); all running against the Neon test branch |

> One concrete AI mistake was caught during this session: when creating the documentation files the AI wrote them to a **wrong path** (a stray space in the drive path: `i:/ .NET` instead of `i:\.NET`), causing `git add` to fail three consecutive times with "pathspec did not match any files". It was spotted by the candidate reporting "I don't see those 2 files", confirmed by an explicit directory listing, and fixed by moving the files to the correct project root. See the **Incorrect-AI Example** section above for the full account.
