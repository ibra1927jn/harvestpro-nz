# Contributing to HarvestPro NZ

Thanks for your interest in contributing! This guide covers our development process.

## Getting Started

Set up the app and its local database as in the [README](README.md#getting-started-local). `npm run dev` alone is not
enough: without the database there is nothing to sign in to.

## Project Structure

```
src/
├── components/     # React UI components (views/, modals/, ui/, common/)
├── context/        # React contexts (AuthContext, MessagingContext)
├── hooks/          # Custom React hooks
├── i18n/           # Every text on screen, in English, Spanish and French
├── integration/    # Integration tests
├── pages/          # Route-level pages, one per role (Manager, TeamLeader, Runner...)
├── repositories/   # Data access layer (Supabase queries)
├── services/       # Business logic services
├── stores/         # Zustand store (useHarvestStore + slices)
├── types/          # TypeScript type definitions
└── utils/          # Shared utilities
```

## Development Workflow

1. **Branch from `main`** — feature branches follow `feat/`, `fix/`, `refactor/` conventions
2. **Write tests** — all new hooks/services need tests. Use `renderHook()` for hooks, `vi.mock()` for service boundaries
3. **Check types** — `npx tsc --noEmit` (0 errors expected)
4. **Run tests** — `npm test`. All of them pass: a red test is a bug in the change or in the test
5. **Build** — `npm run build && npm run perf:budget` (size limits of the first screens)
6. **PR** — CI runs automatically (ci.yml: lint, type-check, test, build)

## Key Conventions

### NZ Compliance
- All wages in **NZD**. The minimum wage of each date is in `NZ_MIN_WAGE_HISTORY` (`src/services/harvestMetrics/pay.ts`, with an identical copy for the server in `supabase/functions/_shared/pay-rules.ts`). Do not write the figure in new code or documents: read it from there
- All timestamps use **NZST** (`nowNZST()`, `toNZST()` from `@/utils/nzst`)
- Payroll adds the **minimum wage top-up** of each day
- A shift of more than 14 h is a forgotten check-out until somebody corrects it: only 14 h are paid

### Testing
- Hooks: `renderHook()` from `@testing-library/react` 
- Store slices: Zustand `set()` spy + inline store creation
- Integration: Mock repository boundaries, test service logic
- `vi.hoisted()` required for mock variables used in `vi.mock()` factories

### Offline-First
- All writes go to IndexedDB queue first (`syncService.addToQueue()`)
- Queue processed when online (cross-tab mutex via Web Locks API)
- Retries before the dead-letter queue depend on the kind of error (`src/services/sync-queue/categorizeError.ts`): 5 if the server refuses the change, 50 if the server fails, 200 without network
- Nothing in the dead-letter queue is deleted by itself: the person sees the reason and can send it again

### Texts
- Every text on screen goes in `src/i18n/locales` in the three languages. `npm run i18n:check` fails on a missing one, and on a word that was replaced by another

## Environment Variables

Required in `.env.local` (copy `.env.example`):
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

`VITE_VAPID_PUBLIC_KEY` is optional: without it there are no notifications with the app closed
([docs/push-notifications.md](docs/push-notifications.md)).

> ⚠️ Never commit `.env` files.

## Questions?

Open an issue or contact the project maintainer.
