# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Prerequisites

- **Node.js**: 24.14.0 (`.nvmrc`; `engines` requires >= 24.14.0 < 25, CI uses 24.14.0)
- **Package Manager**: pnpm >= 10 (use `corepack enable` to activate)

## Commands

### Development

- `pnpm dev` - Start development server with Turbopack (http://localhost:3000)
- `pnpm build` - Build production version with Turbopack
- `pnpm start` - Start production server
- `./dev.sh` - Quick dev start script (kills port 3000, then starts dev server)
- `pnpm dev:clean` - Alternative to dev.sh using npm scripts
- `pnpm stop` - Kill process on port 3000

### Code Quality

- `pnpm lint` - Run ESLint
- `pnpm lint:fix` - Auto-fix ESLint issues
- `pnpm typecheck` - Type-check with `tsc --noEmit`
- `pnpm i18n:unused` - List catalog messages no `t(...)` call reads (CI fails on any)
- `pnpm format` - Format code with Prettier (`pnpm format:check` reports drift; not enforced yet)

### Testing

- `pnpm test` - Run Jest unit tests (`pnpm test:coverage` also enforces the coverage floors in `jest.config.js`, as CI does)
- `pnpm test:watch` - Run Jest tests in watch mode
- `pnpm test:e2e` - Run Playwright E2E tests on Chromium (config: `playwright.config.ts`, tests in `./tests`). Starts its own `next dev` with placeholder OAuth env; reuses a server on :3000 only with `PW_REUSE=1`. `CI=1` builds and runs `next start` instead, with retries and an HTML report
- `pnpm test:e2e:webkit` - The same suite on an iPad WebKit profile (non-blocking in CI)

## Architecture

This is a Next.js 16.5 retirement planning simulator using React 19, TypeScript, and Tailwind CSS v4. The application uses a Monte Carlo simulation approach to model retirement scenarios with market volatility.

### Tech Stack

- **Framework**: Next.js 16 (App Router) with Turbopack
- **UI**: React 19, Tailwind CSS 4, shadcn/ui components (Radix UI)
- **State**: Zustand with localStorage persistence (namespaced per signed-in account)
- **Validation**: zod (API request bodies; the report schema in tests)
- **Charts** use responsive SVG and HTML. `useYearCursor` and `useYearSelection` link a chosen age across assets, paid spending and cash flow. `corridorPlot.ts` keeps the monthly and rate axes separate and uses a single rate series across every zoom level. The cash-flow Sankey has a dedicated layout in `cashflowSankeyLayout.ts`.
- **Auth / sync**: Auth.js (`next-auth` v5) with Google; optional cloud plan sync via Upstash Redis REST
- **Theming**: color-scheme tokens in `src/app/interface.css` (System/Light/Dark, `src/lib/colorScheme.ts`)
- **i18n**: next-intl (locales: en, de)
- **PDF**: React PDF (`@react-pdf/renderer`)
- **Testing**: Jest (unit) + Playwright (E2E)

### Core Architecture

- **State Management**: Zustand store (`src/lib/stores/simulationStore.ts`) with auto-persistence to localStorage and auto-run capability
- **Simulation Engine**: Monte Carlo simulation in `src/lib/simulation/engine.ts` using Box-Muller transform for lognormal distributions
- **Type Safety**: Comprehensive TypeScript interfaces in `src/types/index.ts`
- **Internationalization**: next-intl with locale routing (`/[locale]/...`), translations in `src/i18n/messages/{en,de}.json`
- **Reports**: the PDF is built **in the browser** — there is no report endpoint and no request carries plan data. `GenerateReportButton` lazy-loads `src/lib/pdf-generator/client/generateReportPdf.ts` on click; React PDF renders in a dedicated worker (`client/report.worker.ts`); the four font files are fetched from the app's own origin (`react-pdf/fontAssets.ts`). `src/i18n/__tests__/privacyClaims.test.ts` fails when browser code gains another sender
- **Proxy**: `src/proxy.ts` (Next 16's name for middleware; with `src/app` it must live in `src/`) does next-intl locale routing: `/` and locale-less paths redirect by `NEXT_LOCALE` cookie / `Accept-Language`. `[locale]` has `dynamicParams = false`, so unknown locales 404. A request for the landing page (`/`, `/<locale>`) that carries an Auth.js session cookie is forwarded to `/<locale>/simulation` there, before any HTML (`src/lib/auth/landingForward.ts`; `?stay` keeps the landing page). Only the cookie's presence is read — the proxy never calls Auth.js
- **Security headers**: `next.config.ts` `headers()` (nosniff, referrer, frame, permissions, COOP, a nonce-free CSP; see DEPLOYMENT.md for why there is no `script-src`), checked by `tests/platform.spec.ts`
- **CI/CD**: `.github/workflows/vercel-deploy.yml` — `verify` (lint, typecheck, coverage, E2E against a production build) gates `deploy` (Vercel CLI, `vercel build` on the runner, `NEXT_PUBLIC_BUILD_ID` = commit, `x-build-id` smoke test); see DEPLOYMENT.md
- **Auth & Cloud Sync**: Google sign-in (`src/auth.ts`, `src/lib/auth/env.ts`) and `/api/plans` (`src/lib/server/planStore.ts`, Upstash via `KV_REST_API_*` or `UPSTASH_REDIS_REST_*`) are both optional: without credentials the auth UI hides, `/api/plans` answers 501 and plans stay in localStorage. Protocol: `docs/specs/2026-11-09-sync-protocol.md` — revisions (`x-plan-rev`, atomic compare-and-set in Redis, `412` on a stale write), deletion tombstones (`deletedPlans`), conflict copies instead of last-write-wins, `502` (never `blob: null`) when the store cannot be read, non-production keys prefixed with `VERCEL_ENV`. The UI flags are baked into the prerendered pages at build time; the production deploy fails if the pulled env lacks them (`scripts/check-deploy-env.mjs`)
- **Plan schema guard**: every `/api/plans` request sends `x-plan-schema: PLAN_SCHEMA_VERSION` (`src/lib/plans/schemaVersion.ts`; no header = 1). A different version, or a stored blob newer than the server, gets `409 { error: 'outdated-client' | 'outdated-server' }` and nothing is read or written; for `outdated-client` the tab stops syncing (phase `outdated`) and `SyncReloadNotice` asks for a reload; for `outdated-server` (a rollback) it pauses (phase `server-outdated`) and retries on focus; local edits keep working either way. The blob's `schemaVersion` is the highest version that wrote it. **Bump `PLAN_SCHEMA_VERSION` whenever the persisted plan shape gains a field (or meaning) that older code would misread, rewrite or drop** — e.g. `CashFlow.enabled` made it 2, the v3 sync protocol (`deletedPlans`, `rev`) made it 3, `CashFlow.startOptions` made it 9. Responses also carry `x-build-id` (`NEXT_PUBLIC_BUILD_ID` / `VERCEL_GIT_COMMIT_SHA`, inlined by `next.config.ts`); a different build only *suggests* a reload
- **Dark Mode**: `prefers-color-scheme` by default; an explicit choice sets `<html data-color-scheme>` before first paint. PDFs are always light

### Key Routes

- `/[locale]/` - The landing page (`src/components/landing/`) shares the workspace's chart controls, geometry and colour tokens. During static generation `preview-data.ts` runs the engine for the base and example plans. Only their summaries and chart curves go to the preview. After hydration, `LandingSetupLink` and the header use the guest workspace and `lib/plans/setupProgress` to label the existing links. Keep names and financial data off the public page.
- `/[locale]/setup` - Multi-step wizard for parameter input
- `/[locale]/simulation` - One-page workspace built so the result stays in view while everything is edited (`docs/specs/2026-11-10-result-in-view.md`): a 48 px bar (plan menu, draft state, save; € switch, PDF, Menü); the result canvas — the head `#result` (figures, fan chart with the saved plan as a ghost, change chips), `#cashflow` (Geldfluss), `#withdrawal` (Entnahme, the outcome), `#levers` (Wirkung); the dock (the head's collapsed form, pinned under the bar); and the control column with every input once, in five groups (`person`, `savings`, `flows`, `rule`, `market`). The column is a foldable pane (open by default) from 1180 px, a drawer that shares the available width with the result at 761–1179 and the mode "Eingaben" on phones. Hashes are `#<target>[:<group>]`: `#assumptions` focuses the column, `#assumptions:market` opens a group, `#withdrawal` also opens `rule`; `#compare` is plan comparison as a page mode
- `/api/plans` - Account-scoped plan storage (GET/PUT, needs sign-in and a configured store)
- `/api/pension-import` - GET says whether pension papers can be read (sign-in and store); POST reads one document with Claude for a signed-in account, paid by its own API key (`/key`: GET last four characters, PUT, DELETE)
- `/api/auth/[...nextauth]` - Auth.js handlers

### Simulation Flow

1. User inputs parameters via the setup wizard or the workspace's control column (a lever under Wirkung or a change chip's ✕ is the same kind of edit)
2. `SimulationStore.updateParams()` triggers auto-run (debounced 100ms)
3. `runMonteCarloSimulation()` runs N simulations (default: 500) with lognormal market returns
4. Results include percentile data (P10, P20, P50, P80, P90) and success rate
5. The head's figures and the dock update first, the charts and sections follow in a deferred render; charts show asset evolution, cash flows and the spending corridor
6. Auto-run can be suspended (the setup wizard does this while it is open)

### Simulation Phases

1. **Accumulation Phase** (current age → retirement age): Assets grow with ROI + annual savings
2. **Distribution Phase** (retirement age → end age): Assets deplete with expenses, pension income added

### State Management Details

- **Persistence**: Zustand `persist` stores every store field except run state and results (`TRANSIENT_FIELDS` in `simulationStore.ts`) — today `plans`, `planSuccessRates`, `activePlanId`, `params`, `draftParams`; a new field is persisted without being listed. Results are recomputed on load (the engine is seeded). The entry is written through `src/lib/stores/planStorage.ts`, which never throws (a failed write shows `LocalSaveNotice`), writes only when something stored changed, and stamps the entry with `PLAN_SCHEMA_VERSION`
- **Plans**: Up to 12 named plans (`MAX_PLANS`); one is active. Edits go to a working copy (`draftParams`, `isDirty`) until `savePlanDraft()` or `revertPlanDraft()`; switching plans with unsaved edits goes through `PlanSwitchGuard`
- **Cloud Sync**: When signed in and configured, `PlanCloudSync` merges local and remote plans (`src/lib/stores/planSync.ts`) plan by plan against the persisted sync base (`syncedPlanStamps`); `deletedPlans` holds deletion tombstones; nothing is pushed before a pull succeeded in the session; a 409 `outdated-client` from the schema guard stops sync for the page life (see "Plan schema guard")
- **Auto-run**: Parameter changes trigger simulation after 100ms (debounced)
- **Suspension**: Auto-run can be suspended with `setAutoRunSuspended()` (the setup wizard does)
- **Workspace UI state**: never persisted. Compare mode and the "linked" column group (the one opened last) are mirrored to the URL hash, so reload and Back restore them; `useWorkspaceUiStore` is a small unpersisted store for the rest (open groups, whether the column is unfolded, whether the dock is pinned, active section, sticky geometry), so toggling them does not re-render the page
- **Results on plan changes**: the store holds the working result. `planResultsCache.ts` keeps six results and calculation times in memory, keyed by workspace and the full canonical input via `planResultKey(params)`. Switching plans and restoring or saving a draft reuse only matching results. A miss clears the figures until the calculation finishes. Ordinary input edits keep the previous chart while recalculating.
- **Saved plan's result (ghost)**: `SavedPlanResultsProvider` shares the comparison across the chart, deltas and draft review. While editing, one of the six entries holds the active saved result. A missing comparison gets one request and a shared retry on the background queue (`backgroundQueue.ts` runs levers, uncertain items and this calculation one at a time while idle). `buildDraftChanges` (`src/lib/simulation/draftChanges.ts`) lists what the draft changes, each entry with the patch that takes it back.
- **Several tabs**: tabs share one localStorage entry. A `storage` listener (`syncFromOtherTabs`) and a look-before-write in `planStorage` merge the other tab's plans per plan (`mergePlanLists`, then `applySyncedPlans`) instead of overwriting them. The entry's session part (`activePlanId`, `params`, `draftParams`) is only written by the tab where it changed, so a background tab never replaces the draft of the tab being edited
- **Newer build's data**: an entry with a higher store version or plan-schema stamp than this build's is never migrated down or written over; the tab runs from it read-only in memory and raises the reload notice (`requestReload('required')`)
- **Session**: `SessionProvider` does not refetch on window focus, and `AuthStorageSync` only leaves an account's namespace once `/api/auth/session` itself answered 200 with no session (`src/lib/auth/sessionProbe.ts`); a failed request keeps the workspace and is retried
- **Calculation version**: `CALC_VERSION` (`src/lib/simulation/calcVersion.ts`) is stored next to `planSuccessRates`. **Bump it when an engine change gives a stored plan visibly different numbers** (it is not the plan schema: the plan is read as before). Rates remembered by an older version are set aside on load (`ratesBeforeCalcChange`) instead of being shown as current, and `CalcChangeNotice` explains the change once on `/simulation` (old and new rate of the open plan) until it is dismissed; update its copy (`plans.calcChange`) with the bump
- **Saved Setups**: gone from the store. Pre-plan setups (a v0 entry's `savedSetups`, or the `retirement-simulator-saved-setups` key) are only read, once, by the legacy import in `bootstrapPlans`; plans are the source of truth

### PDF Generation

- **Runtime**: the browser. Click → lazy chunk (`client/generateReportPdf.ts`) → the three stress levers are measured on the simulation worker (`src/lib/insights/leverEffects.ts`) → `transformToReportData` + `mapReportDataToContent` on the main thread → `pdf(<RetirementReport/>).toBlob()` in the report worker → download. The worker is released after a minute idle; without `Worker` the render falls back to the main thread
- **Numbers**: every statement about money moving (pension coverage, bridge need, first-year withdrawal rate, retirement spending, plan score) is read from the engine's ledger through `src/lib/insights/ledger.ts` — never re-derived from the inputs. The stress case ("Deckungslücke") comes from `depletionByAge`, not from the P10 balance reaching zero
- **Errors**: `ReportGenerationError` codes (`chunkLoad` | `fonts` | `render`) map to `report.errors.*` catalog messages; raw exception text is never shown
- **Tests**: `src/lib/pdf-generator/__tests__/renderReport.test.ts` renders the real document in a child Node process (Jest cannot load `@react-pdf/renderer`) and reads the text back; the Zod schema (`schema/reportData.ts`) is used by tests only

### Data Model

- **SimulationParams**: Demographics (ages), assets, income (savings, pension), expenses (monthly, annual), market assumptions (ROI, inflation, volatility, taxes). `annualCostRate` is taken off every year's growth in both market models (`withAnnualCosts`); `expectedRealReturn` is the one formula for the real return the inputs show
- **SimulationResults**: Percentile data for assets and spending at each age, success rate
- **Plan**: Named `SimulationParams` snapshot with id and timestamps (`MAX_PLANS = 12`)
- **One-off income timing**: new plans deposit income at the opening of its booking age. Plans and pre-plan setups without `oneOffIncomeTiming` keep the previous `yearEnd` convention: the next age's opening, or the final year's close after spending for a booking at `endAge`. Both conventions assess tax at the booked age. Duplicates and variants retain the source timing.
- **CashFlow**: one list of incomes, expenses and pensions (`params.cashFlows`); `enabled: false` keeps a flow in the plan but out of every calculation (`isCashFlowEnabled`, see `docs/specs/2026-09-28-flow-switches.md`)
- **Pension amounts**: `inflationLinked: true` quotes a pension in today's euros, anything else in the fixed euros of its own year. `PensionBasis` asks for it next to the amount; `pensionWorthAtAge` states both values by the engine's rules.
- **Vorabpauschale**: `advanceTaxBaseRate` (0 = off) is a constant Basiszins. `src/lib/simulation/advanceTax.ts` holds the rule and the latest published rate (`LATEST_BASE_RATE`, update it every January). The engine settles last year's amount at the start of the next year: allowance first, tax sold from the portfolio, full amount added to the cost basis. The tax is part of `capitalGainsTax` and booked separately as `advanceTax`, so a working year can have a sale that only pays tax.
- **Pension contributions**: `CashFlow.insuranceRate` (pensions only) is the share of the gross amount withheld for health and care insurance. It is booked together with the pension's income tax (`pensionTax*`, `incomeTax`), so every net figure already has it; `withholdsInsurance` tells the cash-flow labels and the PDF to say "Steuern und Beiträge" instead of "Steuern". Absent means nothing is withheld, and the example plan pays for insurance as an expense (`nameKey: 'health'`).
- **Pension import** (`docs/specs/2026-12-24-pension-import.md`): the model only transcribes (`src/lib/server/pensionExtraction.ts`, the one module that may import the Anthropic SDK); all arithmetic is in `src/lib/pensionImport/proposal.ts`. The model is fixed to Claude Opus 5.6 without a fallback. Each account's API key is encrypted in the store (`src/lib/server/importKey.ts`) and never sent back to the browser. Never log or store a document, a file name or an answer, never log a key, and never commit a real statement as a fixture. `CashFlow.startOptions` keeps the starts a statement allows for the chooser in `CashFlowForm`; the engine ignores them.
- **Longevity**: `src/lib/longevity/lifeTable.ts` holds the Destatis period table (survivors by age, men and women). `LongevityNote` states how many people outlive a horizon (setup, `PersonalGroup`, `AssumptionList`; the PDF's limitations say the same). It explains the plan's end and is never an input of the engine.
- **Survivor case**: `SimulationParams.survivor` is a what-if that only `buildAssumptionChecks` sets (couples, at `firstDeathMedianAge`); no input writes it and `normalizePersistedParams` drops it. `buildCashFlowSeries` puts the smaller budget into `baselineExtra*` and scales the largest pension; `budgetStep` lets rules that remember last year's spending take the step.
- **DEFAULT_PARAMS**: Realistic German retirement scenario (see `src/types/index.ts`). The withdrawal rate (`dsWithdrawalRate`, default 4 %) is what the portfolio pays *on top of* pensions and other income (`docs/specs/2026-11-09-withdrawal-rules-with-income.md`). The landing preview is rebuilt automatically. Its tests check the terminal balances and starting success rates. The engine master in `engine-golden.test.ts` is frozen at its own parameter set.

### Component Structure

- **UI Components**: shadcn/ui components in `src/components/ui/`
- **Workspace** (`src/components/workspace/`): the one-page `/simulation` UI
  - `WorkspaceProvider` + `useWorkspace()`: page API (`openEditor`, `toggleGroup`, `setColumnOpen`, `scrollToSection`, compare mode); `useWorkspaceHash` (hash ↔ state, German aliases), `useScrollSpy` + `useWorkspaceUiStore`, `useStickyOffset`, `usePanelMode` (`docked` ≥1180 / `drawer` 761–1179 / `sheet` ≤760); pure rules in `workspaceNav.ts`
  - `ResultBar` (plan menu, draft state, Verwerfen, "Speichern ▾", Cmd/Ctrl+S; € switch, PDF, Menü), `ResultDock` (pinned figures and `MiniFanChart`, with `FirstDrawLink` in the chart slot on the phone’s Result tab above 520 px in height, one IntersectionObserver on the head's chart), `ResultFigures` (rate, end assets, deltas, run status — the surface in view carries the canonical test ids, the other one `head-`/`dock-`), `ChangeChips` (`ChangeRow` in the head, `ChangeMenu` in the dock), `SectionIndex` (`SectionAnchors` above the canvas or in the fixed phone `ModeBar` alongside Eingaben, F6 moves between the current section and inputs), `Popover`, `PlanMenu`, `PlanManagerDialog`, `EuroDisplay`
  - `sections/`: `ResultHead`, `CashflowSection`, `WithdrawalSection` (the outcome), `LeversSection` (Wirkung) on a shared `WorkspaceSection`
  - `edit/`: `EditPanel` — the control column: an `<aside>` with five groups (`COLUMN_GROUPS`), a persistent `GroupJump` menu, sticky headers with a key figure (`useGroupSummaries`) and a dot for unsaved changes, several open at once, code-split bodies (`panelContent.tsx`), `focusField` for deep links, Escape back to what led in
  - `levers/`: `LeverImpactList`, `UncertainFlowsList` ("Unsichere Posten"), `useLeverMeasurements` / `useFlowMeasurements` (background runs gated on idleness, sharing one queue). `AssumptionList` ("Unsichere Annahmen") and `ReturnRange` in the head share one measurement of `buildAssumptionChecks` through `AssumptionChecksProvider`: the head only runs the two return checks, the others wait until the list is near
  - `YearStepper.tsx` shares an inspected age between `FanYearReader`, `FanYearTable`, `FundingGapChart`, `CashflowCard`, `SpendingCorridorChart` and `StrategyComparison`. The selection lives in `useWorkspaceUiStore` for the active plan. Only explicit choices carry across sections.
  - `useSavedPlanResults` (the ghost's result), `useDraftChanges` (chips, counts, group dots), `savedDelta.ts`
  - The workspace loads the cash-flow ledger, impact analysis, strategy comparison and age planner on demand. `preloadOnIntent` starts a retryable import on pointer or keyboard intent. `ViewLoading` pairs each placeholder with a status message. Keep the section heading or tab bar mounted outside its `SectionBoundary` so navigation works even if a module cannot load.
  - Shared: `LazyMount` (mount near the viewport, `data-lazy-state`), `AnimatedNumber` (tweened numbers; tests read `data-value`), `Skeleton`
- **Plans**: Plan switcher, switch guard, name/scenario dialogs and `planSections.ts` (the column's groups and their body ids) in `src/components/plans/`; `WithdrawalPlanner.tsx` holds both halves of Entnahme — `WithdrawalRuleGroup` (the rule, in the column) and `WithdrawalOutcome` (corridor, spending and first sale details, five-rule and retirement age comparisons on the canvas); the other group bodies are in `src/components/plans/editor/` (`PersonalGroup`, `SavingsGroup`, `FlowsGroup`, `MarketGroup`, `shared.tsx`)
- **Compare and fan chart**: `CompareView` runs the selected plans. `CompareInputs` lists differences by setting and cash flow, and `CompareOutcomes` shows each plan's results. The asset charts in `src/components/simulation-compact/` share `FanRange`, `FanToolbar`, `FanTimeline` and the keyboard controls in `YearTable`. `CompareFanChart` maps each series onto a common axis by age and shares its local selection with `CompareSpending`. `FanChartCard` uses the working plan's selection, draws the saved plan underneath and holds the value axis during edits. `fanGeometry.ts` supplies the chart geometry.
- **Auth**: Account menu, auth provider, cloud sync in `src/components/auth/`
- **Guided setup** (`/[locale]/setup`) stores each plan’s visited and completed steps under `retirement-setup-progress` in its own workspace. `useSetupProgress` waits for the account namespace to settle. The latest plan keeps the original top-level fields, and finishing clears only its own bookmark. `WizardSliderField` uses `forms/fields/useSliderEntry.tsx` in both setup and the editor. `WizardLiveResult` starts with up to 300 paths or all historical start years. `WizardPreviewHeader` can request the complete plan size for a simulation. The result belongs to both the source parameters and the run count. Changing the plan size resets this local choice. `WizardProjection` shares the workspace euro preference and asset chart controls but keeps its age selection local. `isUntouchedStarter` checks the saved starter so an edit saved under the default name still gets the update and copy choices. `WizardChanges` and `ScenarioPlanDialog` render the same `PlanChanges` list. `WizardFinishDialog` uses `duplicatePlan` to open a copy with the draft's one-off income timing.
- **Form Components**: Setup wizard fields and labeled inputs in `src/components/forms/`. `fields/FlowAmountEditor.tsx` edits just the amount in a column row. Enter or blur commits to the draft and Escape cancels.
- **Observed budgets**: When tracking a monthly lifestyle minimum, the engine also records each path's lowest ordinary monthly spending across retirement. `budgetLevels` reports only whole-cent thresholds and counts at selected shares. It uses the same tolerance as the minimum test and includes ties. Without a minimum the same levels are kept for the starting budget (`startingBudget.levels`); `dependableSpending` reads the 90 % level for the sentence under the success rate (`DependableSpending`, also in the setup preview and the PDF).
- **Funding gaps by age**: `ShortfallDistribution` accumulates counts and monthly gap sums as each path is processed. `ShortfallSummary.byAge` averages over paths affected at that age (including repeat misses). These differ from the ledger's all-path means, the first-miss distribution and lifetime medians. `CashflowGap` follows the selected year and euro basis.
- **Chart Components**: visualizations in `src/components/charts/`; `CashflowSankey` + `CashflowCard` (the "Aufstellung") share one expanded state and drill into flows via `src/lib/simulation/flowBreakdown.ts`
- **Report Components**: PDF report document and sections in `src/lib/pdf-generator/react-pdf/`
- **Navigation**: Locale switcher, appearance switch, header controls menu, skip links in `src/components/navigation/`

### Copy & Register

- German UI copy uses informal "du" (lowercase du/dein). The PDF report (`src/lib/pdf-generator/**`) stays formal "Sie"; copy shared by both (e.g. `src/lib/insights/recommendations.ts`) is written without direct address
- `en.json` and `de.json` must keep identical key sets
- One word per thing, in both languages: "Ruhestand" is when work stops, "Rente" is the payment ("Rentenalter" only for the statutory start). A simulated path is a "Verlauf". The 10th, 50th and 90th percentile are "schwacher Verlauf", "Median" and "starker Verlauf" ("weak path", "strong path"), explained as "1 von 10 hat weniger"; bands are "8 von 10" and "6 von 10 Verläufen". P10/P90 only appear as column heads in dense tables and in the PDF
