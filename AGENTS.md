# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project Overview

Habitrack is a modern habit tracking web application built as a progressive web app (PWA) with calendar-based visualization for habit logging. The stack includes React 19 + TypeScript, React Router v8 in framework mode (route loaders and actions own all server data), Vite, Zustand for client-only UI state, HeroUI components, Tailwind CSS v4, and Supabase as the backend.

## Essential Commands

### Development

```bash
yarn dev               # Start development server
yarn build            # Production build (prebuild runs typecheck, eslint:check and prettier:check)
yarn typecheck        # TypeScript type checking
yarn eslint:check     # ESLint linting
yarn eslint:fix       # Fix ESLint issues
yarn prettier:check   # Check Prettier formatting
yarn prettier:write   # Apply Prettier formatting
```

### Testing

```bash
yarn test             # Run tests with Vitest
yarn test:watch       # Run tests in watch mode
yarn test:coverage    # Run tests with coverage
```

### Database (Supabase)

```bash
yarn db:start          # Start local Supabase (requires Docker)
yarn db:stop           # Stop local Supabase
yarn db:restart        # Stop and start local Supabase
yarn db:status         # Check current status of local database
yarn db:reset          # Reset DB with migrations and seeds
yarn db:diff           # Generate a migration from the schema files (supabase db schema declarative sync), supplying the migration name after the -f flag
yarn db:diff:storage   # Diff the live storage schema (bucket policies) against the migrations
yarn db:migration:new  # Create an empty migration file
yarn db:migration:up   # Apply current migrations
yarn db:gen-types      # Generate types into supabase/database.types.ts (patched and linted afterwards)
yarn lint:sql          # SQLFluff SQL linting
yarn fix:sql           # Fix SQL formatting
```

## Architecture Overview

### Technology Stack

- **Frontend**: React 19, TypeScript 6, Vite 8, React Router v8 (framework mode, SSR enabled, data loaded in server `loader`s, app UI rendered in the browser behind an app-shell `HydrateFallback`)
- **Server data**: React Router `middleware`/`loader`/`action` on the server, `clientMiddleware`/`clientLoader`/`clientAction` in the browser (browser caches and the occurrence writes), fetchers and revalidation
- **Client UI state**: Zustand v5 with Immer middleware (drawers, add habit dialog, confirmation dialog, calendar filters, mobile sidebar, theme)
- **UI**: HeroUI v3 (React Aria-based), Tailwind CSS v4
- **Backend**: Supabase (PostgreSQL, Auth, Storage, Real-time)
- **Testing**: Vitest, React Testing Library

### Path Aliases

Use these aliases throughout the codebase:

- `@components` → `src/components`
- `@pages` → `src/pages`
- `@stores` → `src/stores`
- `@services` → `src/services`
- `@hooks` → `src/hooks`
- `@models` → `src/models`
- `@utils` → `src/utils`
- `@const` → `src/constants`
- `@db-types` → `supabase/database.types`
- `@tests` → `tests`

### Key Directories

- **`src/routes.ts`**: Route config. Every route has an explicit `id`; app routes are nested under the `app` layout (`src/App.tsx`), calendar views under the `calendar` layout (`src/pages/CalendarLayout.tsx`)
- **`src/pages/`**: Route modules (page component plus `loader`/`action`/`clientLoader`/`clientAction`/`ErrorBoundary` exports), typed via `./+types/<File>`
- **`src/routes/resources/`**: Component-less resource routes used only by fetchers (`/resources/occurrences`, `/resources/notes`, `/resources/habits`)
- **`src/components/`**: Domain-organized components (calendar, habit, account, common)
- **`src/services/`**: Supabase API service layer, plus the calendar range caches (`calendar-data.service.ts`)
- **`src/stores/`**: Zustand client UI state only (`ui.store.ts`, `theme.store.ts`, combined in `bound.store.ts`)
- **`src/landing/`**: Marketing landing page, prerendered at `/`
- **`supabase/`**: Database migrations, schema, and generated types
- **`supabase/functions/mcp/`**: Remote MCP server edge function (see [docs/MCP_SERVER.md](docs/MCP_SERVER.md))

### Data and State Pattern

Server data never goes into Zustand. See [docs/STATE_MIGRATION.md](docs/STATE_MIGRATION.md) for the full history and rationale.

- **Supabase client**:
  - The session lives in cookies (`@supabase/ssr`). The `app` layout puts the request's client into `supabaseContext`. Its `clientMiddleware` uses the browser client, and its server `middleware` (`supabaseMiddleware`) creates a server client per request and sends refreshed auth cookies back with the response.
  - Every service takes the client (`TypedSupabaseClient`) as its first argument. Loaders and actions pass `context.get(supabaseContext)`. Components and hooks that must call Supabase directly use `getSupabaseBrowserClient()`.
  - Habits, habit details, notes, settings and OAuth consent sit under the pathless `authenticated` layout (`src/pages/AuthenticatedLayout.tsx`). Its server `middleware` redirects signed-out document requests, and its `clientMiddleware` signed-out navigations, to `/login?returnTo=…` (`getLoginPath`). The login, register and anonymous-login pages go back to `returnTo` (`getReturnToPath`). The calendar stays public.
  - Auth redirects land on `/auth/callback` (`src/pages/AuthCallbackPage.tsx`). Its server `loader` exchanges an OAuth or PKCE `code`, or verifies an email `token_hash`, then redirects to `next`, which `getSafeRedirectPath` keeps on the same origin. Email redirects go through it too, and a `next` that points back at the callback is unwrapped. Email templates link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=…&next={{ .RedirectTo }}` (local copies in `supabase/templates/`).
- **Loading**:
  - The `app` layout's server `middleware` puts the verified session user into `userContext` and a once-per-request profile loader into `profileContext` (`await context.get(profileContext)()`). Its server `middleware` also reads the flash cookie (`flashMiddleware`). Its `clientMiddleware` sets the browser client and the session user for client loaders and the occurrence actions.
  - The `app` layout's server `loader` returns `{ appData, toasts }`: a streamed promise of `{ user, profile, habits }`, and the flash toasts an action left before redirecting, which `App` shows. Its `clientLoader` (`hydrate = true`) awaits it and records the first day of the week for the calendar. Read the data via `useUser`/`useProfile`/`useHabits`. A habit's `trait` is free text and its `color` a hex from `HABIT_PICKER_COLORS` (`@const`) or a custom one; `useTraits()` lists the built-in traits plus the user's own for suggestions.
  - The `calendar` layout's server `loader` computes the range from the URL, profile, `Accept-Language` and the `tz` cookie (`getRequestLocale`/`getRequestTimeZone`) and streams the raw entries. Its `clientLoader` returns `{ calendarData, occurrenceDetails, rangeKey }` without awaiting them: later ranges come from the browser range cache (settled at once when cached), and the first load seeds the cache from `serverLoader()`. Only a reload of the range on screen awaits `calendarData` (`waitForShownData`, with the layout registering its range through `useShownLoaderKey`), so pending writes stay applied until the new entries arrive. Read via `useCalendarData()`, which returns empty data until the entries arrive and doesn't suspend. Occurrences carry no metric values or stock usages: read them with `useOccurrenceDetails()` inside a `<Suspense>` boundary keyed by `useCalendarRangeKey()`. Only the current range is loaded, with no sibling prefetch.
  - Pages load their own data in server `loader`s (habit stats, a habit, the notes list, connected identities, OAuth consent). Server code that needs the visitor's time zone reads the `tz` cookie, never `getLocalTimeZone()`.
  - Navigations never wait for page data. A page's server `loader` returns its data as an un-awaited promise (catch it in the loader, or make it never reject), and its `clientLoader` returns `streamData(serverLoader().then((data) => data.<field>))` without awaiting it, so the page opens at once (habits, habit details, notes, settings). Where a reload of the data on screen must not commit before the data arrives (pending submission values would revert), the page registers what it shows with `useShownLoaderKey(routeId, key)` and the `clientLoader` calls `waitForShownData(routeId, key, promise)` (calendar, habit details, settings). Read the promise with `React.use()` inside a small `<Suspense>` boundary, keyed by the route param when the same route can show different data (`habitId`), or with `useStreamedValue()` where suspending isn't wanted. `streamResolvedData(value)` makes a settled one that renders without suspending. Revalidations run in a transition, so the previous values stay until the new ones arrive. Tests render such components inside `await act(async () => render(...))`, or the suspended render never retries.
  - `AppShellSkeleton` is only the app layout's `HydrateFallback`. Pending navigations, fetchers and streamed data (`useIsStreamingData()`) show `GlobalProgressBar` (rendered by the root route), a slim top bar that appears after 150 ms.
- **Mutations**:
  - Every write goes through a route server `action`. Branch on an `intent` and type the payloads in `src/models/*-submission.model.ts`. Services that build URLs take the request's `origin` (`new URL(request.url).origin`), never `window.location`.
  - A write that spans several rows is one database function, so it applies fully or not at all: `create_habit_with_metrics`, `save_habit_metrics`, `save_stock`, `save_occurrence` (`SECURITY INVOKER`, `user_id` from `auth.uid()`). Validate and compute in the action first, then make the one `rpc()` call through its service.
  - A route whose writes change browser-cached calendar data also exports a `clientAction` that awaits `serverAction()` and clears the cache in `finally` (`/habits/:habitId`, `/resources/notes`, `/resources/occurrences`).
  - Files larger than a server function's request body limit (about 4.5 MB) never go to an action. Occurrence photos are compressed and uploaded from the browser by `useOccurrenceFetcher`, and the action receives their storage paths. Google sign-in and identity linking call the browser client directly, because they leave the page.
  - UI that belongs to one page submits to that page's route. Global UI (drawers) submits to a `/resources/*` route.
  - A form that maps to flat fields posts its named inputs through `<ActionForm fetcher action>` (`@components`), which shows the action's `fieldErrors` next to the fields (`<FieldError />` inside each field). Nested parts go in one hidden field as JSON, which the action reads with `getFormJson` (e.g. habit metric definitions, stock metric defaults). Pass `encType="multipart/form-data"` when the form has a file input. Send a whole JSON body (`encType: 'application/json'`) only when nothing in it is flat (the occurrence writes).
- **Submitting**:
  - Components submit with `useActionFetcher(onSuccess)` (a `useFetcher` that shows the result's toasts and calls `onSuccess` once the action returns `{ ok: true }`), or `<Form>` with `useActionToasts(actionData)`. Pending UI comes from `fetcher.state`/`useNavigation()`/`useIsSubmitting()`, not `useState`.
  - Block a new submission on a shared fetcher while one is pending.
  - Optimistic UI reads pending writes from `useFetchers()` (`collectPendingCalendarWrites`/`collectPendingHabitWrites` from `@utils`) or the submitting fetcher's `formData`, never Zustand. `useCalendarData()` already includes pending calendar writes. A form that closes on submit runs on a keyed fetcher (`useActionFetcher(onSuccess, { key, onFailure })`) owned by a component that stays mounted, so the result's toasts still show.
- **Results**:
  - Actions never show toasts. They return them in the result (`ActionResult` in `src/models/action-result.model.ts`), and the submitting component shows them. A toast for the page after a redirect goes through `redirectWithToasts(url, toasts)`, a flash cookie the app layout's loader reads and clears.
  - Wrap action work in `runAction(promise, actionType)`. It returns `{ ok: true, toasts }` or `{ ok: false, error, toasts }` with the standard messages, without a 4xx status, so partial writes still revalidate.
  - Return a 400 only for failures that wrote nothing, e.g. `failAction(title, error)`.
  - Validate user input in the action before writing: collect `FieldErrors` and call `assertValidFields(fieldErrors)`. It throws a `FieldValidationError`, which `runAction` returns as `failValidation(fieldErrors)`, a 400 with `fieldErrors` and no toast. Read text fields with `getFormText(formData, name)` (trimmed).
- **Revalidation**:
  - React Router revalidates active loaders after each action. In framework mode with SSR, single fetch also revalidates every loader on every navigation by default (data mode only does on param or search changes), so a memory-router test doesn't show the real behaviour.
  - The `app` layout's `shouldRevalidate` (`shouldRevalidateAppData`) skips that: it reloads after a successful submission until a load completes (`trackAppDataLoad` in its `clientLoader`, so a navigation that interrupts that revalidation still reloads), on `revalidate()` and same-URL navigations, and not on other navigations.
  - Add `shouldRevalidate` where the defaults miss a reload or a loader is expensive. The `calendar` layout has one, because it reads its child routes' params.
  - Don't navigate to the same URL just to tidy it: that reloads every loader on the page.
  - Writes that change calendar data clear the browser cache with `clearCalendarData()` (or `invalidateCalendarOccurrences`/`invalidateCalendarNotes`) in a `clientAction`'s `finally`.
  - The calendar `clientLoader` calls `claimCalendarData(userId)`, which clears the cache when the signed-in user changed. Server sign-ins send no auth event to the browser.
- **View transitions**: Animate with React's `<ViewTransition>` (`import { ViewTransition } from 'react'`), never React Router's deprecated `viewTransition` option or `useViewTransitionState`. Router navigations, fetcher updates and revalidations already run in `startTransition`. Calendar grids go through `CalendarPeriodTransition`, which picks the slide direction from the period it last showed. Give list items a keyed `<ViewTransition>` directly around the item (no wrapper element), with `default="none"` when only enter and exit should animate. The classes live in `src/index.css`.
- **URL state**: Prefer search params for shareable UI state. Scroll depth isn't: `/notes` loads more pages with keyed fetchers (`?before=<cursor>`), so earlier pages are never fetched again.
- **Route URLs**: Build every link, navigation, fetcher action and redirect with `href()` from `react-router` (`href('/habits/:habitId', { habitId })`), never a hand-written path. Calendar URLs go through `getCalendarHref(view, date?)` from `@utils`.
- **Zustand**: Only for client UI state that has no server source.

### Database Schema Changes - Quick Reference

#### 1. Modify the Declarative Schema

Edit the appropriate schema file in `supabase/schemas/`:

- `05_habits.sql` - Habits table
- `06_occurrences.sql` - Occurrences table
- `07_notes.sql` - Notes table
- `08_habit_metrics.sql` - Habit metrics table
- `09_occurrence_metric_values.sql` - Occurrence metric values table
- `10_accounts.sql` - User accounts table
- `11_habit_stocks.sql` - Habit stocks table
- `12_habit_stock_metric_defaults.sql` - Stock metric defaults table
- `13_occurrence_stock_usages.sql` - Occurrence stock usages table

Create a new declarative schema file for any new standalone entity introduced

#### 2. Run Migration Workflow

```bash
# Generate a migration from the schema files (the local database can keep running)
yarn db:diff -f <migration_name>

# Review the generated migration in supabase/migrations/
# Ensure it only contains intended changes

# Start the local database if it isn't running, then apply the migrations
yarn db:start
yarn db:migration:up

# Regenerate TypeScript types
yarn db:gen-types
```

#### 3. Key Notes

- `yarn db:diff` runs `supabase db schema declarative sync --no-apply` (pg-delta, the CLI's default engine). It compares the schema files with the migration history, not with the live database, so it ignores changes made in Studio or `psql`. Make every schema change in `supabase/schemas/`. Don't use plain `supabase db diff -f` for schema changes: it diffs the live database and ignores the schema files
- Files are ordered by their dependencies, not their names. The numeric prefixes only group them for reading
- Schema files can't hold data changes (`INSERT`/`UPDATE`/`DELETE`, including storage bucket rows). Put those in seeds or a hand-written migration (`yarn db:migration:new <name> < /dev/null`, which otherwise waits for SQL on stdin)
- Always review the generated migration: default privileges can add `GRANT`/`REVOKE` lines you didn't write
- After db:gen-types, new fields appear in supabase/database.types.ts and flow through to model types via TablesInsert<'tablename'> and TablesUpdate<'tablename'>
- Use DEFAULT values for new columns to ensure backwards compatibility with existing data

### Storage Configuration

Supabase storage buckets:

- `habit_icons`: Public bucket (100KB limit per file)
- `occurrence_photos`: Private bucket (5MB limit per file), uploaded from the browser into `<userId>/<habitId>/`. New `photo_paths` are appended by `save_occurrence`, and a removed one goes through `remove_occurrence_photo_path`, one `UPDATE` each

### Environment Requirements

- Node.js 24.22.3
- Docker (for local Supabase)
- Yarn is used as a package manager and is automatically available via Corepack (bundled with Node.js)

### Supabase Keys

- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are inlined into the client and server bundles through Vite `define` (declared in `src/globals.d.ts`). Every client that acts for a user uses the publishable key, so Row Level Security applies.
- `SUPABASE_SECRET_KEY` bypasses Row Level Security. Only `getSupabaseAdminClient` in `src/utils/supabase-admin.server.ts` reads it, from `process.env` at runtime. Never add it to `define`, and import that module by its path, not through the `@utils` barrel, so it stays out of the client bundle.

### Testing Approach

- **Vitest** with jsdom environment for unit tests
- **React Testing Library** for component testing
- Route `loader`/`action`/`clientLoader`/`clientAction` functions and middleware are tested directly with `makeRouteArgs()` from `@tests` (builds the request plus a `RouterContextProvider` carrying `userContext` and `testSupabaseClient` in `supabaseContext`), with `@services` mocked. Service call assertions expect `testSupabaseClient` as the first argument
- In test mode, Vite defines placeholder `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` values (`TEST_ENV` in `vite.config.ts`). `getSupabaseBrowserClient()` returns an empty stub under test, so mock it from `@utils` when a component's Supabase call is asserted
- Components that use loader data, fetchers or `<Form>` render inside `createRoutesStub` from `react-router`
- Test files located alongside components or in dedicated test directories
- Coverage reports available with `yarn test:coverage`

### Build & Deploy

- Vercel via the `@vercel/react-router` preset (SSR), with preview deployments for PRs
- `yarn build` emits a bundle visualizer report; manual chunks are defined in `vite.config.ts`

### Feature Documentation

End-to-end documentation for complex features (database → models → services → route loaders/actions → UI):

- **[docs/METRICS.md](docs/METRICS.md)** - Habit metric definitions and occurrence metric values
- **[docs/STOCKS.md](docs/STOCKS.md)** - Habit stocks, stock metric defaults, occurrence stock usages, auto-depletion
- **[docs/COSTS.md](docs/COSTS.md)** - Occurrence cost calculation, period summaries, multi-currency handling
- **[docs/STATE_MIGRATION.md](docs/STATE_MIGRATION.md)** - Zustand → React Router data APIs migration record and the roadmap for full-stack React Router features
- **[docs/MCP_SERVER.md](docs/MCP_SERVER.md)** - Remote MCP server, OAuth flow and consent page

When any of these features are modified, update the corresponding documentation to reflect the changes.

### Important Conventions

#### Comments

Never add explanatory comments unless absolutely necessary.

Code must be clean, readable, and self-documenting.

If a comment is necessary, use the multi-line comments (block comments) format. JSDoc and TODO comments are allowed.

Never use single-line comments except for ESLint or TypeScript directives.

- **Imports**: Use `@` path aliases as defined in tsconfig.json
- **Components**: Arrow functions preferred over function declarations
- **Export Style**: Default exports preferred for components and hooks; named exports preferred for service methods
- **Barrel Files**: When adding a new component, hook, model, service, store, or util, export them from the respective barrel files and then import using a corresponding import alias
- **File Naming**: Use PascalCase for React component files and lowercase-with-hyphens for directories and any other files
- **Types Inference**: Prefer inferred types over explicit annotations where possible
- **Object Shapes**: Prefer TypeScript's type aliases over interfaces for defining object shapes
