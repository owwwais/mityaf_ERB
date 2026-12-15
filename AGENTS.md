<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Mityaf ERP conventions

- Modular monolith: each domain lives in `src/modules/<name>/` (`schema.ts`, `queries.ts`, `actions.ts`, `components/`). Navigation comes only from `src/modules/registry.ts`.
- Every query and Server Action starts with `requireUser()` (or `requireAdmin()`); pages are never the only auth check. The one deliberate exception is the client quote link: `src/modules/pricing/public.ts` and `public-actions.ts`, where the random share token is the only credential and only client-safe fields leave the server. Keep internal logic such as `convertQuoteToProject` in plain (non-`"use server"`) modules so it is never callable from the browser. The second exception is the website lead webhook `src/app/api/leads/route.ts`: it is off unless `LEADS_WEBHOOK_SECRET` (16+ chars) is set, checks that secret in constant time before reading the body, caps the body at 32KB, and hands off to the plain module `src/modules/crm/lead-intake.ts`.
- Money logic is pure and unit-tested: `src/modules/pricing/engine.ts` (including `clientBreakdown`), `src/modules/finance/{distribution,settlement,contributions}.ts`, `src/modules/projects/installments.ts`, `src/modules/subscriptions/billing.ts`. Change the tests with the logic and run `npm test`.
- Other pure, tested logic: support SLA clock `src/modules/support/sla.ts`, client import/lead parsing and the client timeline in `src/modules/crm/{import,leads,timeline,contact}.ts`. Quote send checklist and estimate accuracy from delivered projects: `src/modules/pricing/{checklist,accuracy}.ts`. The 13-week cash forecast is `src/modules/finance/forecast.ts` (only confirmed money moves the balance; overdue amounts and weighted open quotes are shown as upside, never as cash). Plan goals per phase and the Notion hypotheses, measured from real records, are `src/modules/plan/{goals,hypotheses}.ts`.
- Documents live in `src/modules/documents/`. Invoices and credit notes are immutable snapshots (seller, buyer, lines, QR) numbered from one sequence: never update or delete an invoice; correct it only with a credit note (`issueCreditNote`). Every action that edits or deletes a payment must call `invoicedPaymentBlock` from `guard.ts`. Pure and tested: amounts in Arabic words `src/lib/tafqit.ts`, the ZATCA phase-1 QR `zatca.ts`, invoice math `invoice.ts`, and the dependency-free xlsx writer `src/lib/xlsx.ts`. The backup (`backup.ts`, admin-only route `/settings/backup`) must never include password hashes, share tokens or file bytes.
- Two-partner approvals live in `src/modules/governance/`: rules and workload are pure and tested (`rules.ts`, `workload.ts`); `gate.ts` is the plain server module the pricing and expense actions call. A low-margin or over-capacity quote must not be sent, shared or accepted until the other user approves its current price fingerprint; check the gate on the server in every such action, never only by disabling buttons.
- AI features (`src/modules/ai/`) are optional: everything must work without `ANTHROPIC_API_KEY`, and AI output is a suggestion the user reviews, never a saved fact.
- Schema changes: edit the module's `schema.ts`, then `npm run db:generate`. Never hand-edit files in `drizzle/`.
- The database is Postgres everywhere: PGlite locally (no `DATABASE_URL`), any hosted Postgres otherwise. Do not add driver-specific SQL.
- UI is Arabic RTL. Use logical Tailwind utilities (`ps-`, `me-`, `start-`), format numbers and dates through `src/lib/format.ts`, and parse user-typed numbers through `src/lib/validation.ts` (Arabic digits are accepted).
- Visual identity mirrors mityaf.com; tokens are in `src/app/globals.css`. Use the tokens (`bg-surface`, `text-ink-2`, `border-line`, `rounded-sm|md|lg`) rather than raw colors.

