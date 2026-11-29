# Zustand → React Router data APIs: migration plan

## Context

Habitrack runs React Router 8.4 in framework mode (`ssr: true`, Vercel preset), but only on paper. `src/routes.ts` has the landing index and one splat route (`App.tsx`). That route renders the old declarative `<Routes>` from `AppRoutes.tsx`. All server data lives in one Zustand bound store (`src/stores/bound.store.ts`): user, profile, habits, traits, occurrences, notes, metrics and stocks, plus UI state. A `subscribeWithSelector` subscription refetches everything when `user` or `calendarRange` changes. The calendar components push `calendarRange` into the store from effects that read URL params.

The React Router docs (`explanation/state-management`, `how-to/client-data`, `how-to/optimize-revalidation`) say that network data, pending flags and URL-derived values should not live in a client store. Loaders, actions, fetchers and revalidation already handle them. In this codebase that covers the hand-written cache-version guards, the `isFetching`/`isSaving` flags, the `calendarRange` sync, and the cross-slice patching in `metrics.store.ts` and `stocks.store.ts`. These all go away.

Decisions already made:

- **Data loads in the browser.** Use `clientLoader`/`clientAction` with the existing browser Supabase client. The session stays in localStorage. App routes server-render a `HydrateFallback`. Moving a route to a server `loader` with `@supabase/ssr` is a possible later phase and is out of scope here.
- **Calendar filters and drawers stay in Zustand.** They become pure UI state: ids and dates only, never entity objects.

Goal: a sequence of small PRs that can each ship on their own. Every PR leaves the app working.

## Status

The migration is complete: PRs 1–11 have shipped. All server data lives in route loaders and actions, and Zustand holds only client UI state (`ui.store.ts`, `theme.store.ts`). The [Future work](#future-work-full-stack-react-router) section is the roadmap for using React Router's full-stack features. Its first step, cookie sessions (§1), shipped in #495. The second, the auth callback route, shipped in #497. The third, the server auth guard, shipped in #498 together with the landing page's auth-state reveal. The fourth, server loaders, shipped in #499. The fifth, server actions, is done: toasts returned in action results shipped in #505, server actions for everything but occurrences in #506, and the occurrence server action is done on `refactor/occurrence-server-action`. Simplifying revalidation, which completes §1, shipped in #509. §2 ran as three PRs: type-safe `href()` shipped in #510, the settings, trait and note forms in #511, and the habit and stock forms, which complete §2, are done on `refactor/habit-stock-forms`.

## Target end state

| Concern                                     | Final home                                                                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session user, profile                       | App layout `clientMiddleware` (sets `userContext`) plus `clientLoader`. Read with `useRouteLoaderData('app')`                                                               |
| Habits, traits                              | App layout `loader`, with the default revalidation since §1                                                                                                                 |
| Habit stats, habit details                  | `habits` and `habits/:habitId` route `clientLoader`s. An unknown id throws `data(null, { status: 404 })` and renders the route `ErrorBoundary`                              |
| Occurrences and notes for the visible range | Calendar route `clientLoader`s that read through the existing `createCalendarRangeCache` (moved out of the slices). This keeps sibling prefetch and instant month switching |
| Notes list (infinite scroll)                | `notes` route `clientLoader` loads page 0. Later pages load with `useFetcher().load('/notes?page=n')`                                                                       |
| All mutations                               | `clientAction`s, called through `<Form>`/`useFetcher`. Revalidation replaces the manual store patching                                                                      |
| Pending state                               | `useNavigation()` / `fetcher.state` instead of `isSaving`/`isAuthenticating` `useState`                                                                                     |
| **Zustand keeps**                           | `confirmation` (the promise-based `askConfirmation`), `isMobileSidebarOpen`, `occurrenceDrawer`/`noteDrawer` (open state plus ids and dates), `calendarFilters`, `theme`    |
| **Zustand loses**                           | `user`, `profile`, `habits`, `traits`, `occurrences*`, `notes*`, metrics, stocks, `calendarRange`, every `isFetching*` flag, and the `subscribeWithSelector` subscription   |

The store is created once at module level with `create`. Zustand's SSR guidance prefers a store per request (`createStore` plus a context provider). That is not needed here, because the remaining store holds only UI defaults and nothing writes to it on the server. Rule: never call `set` during render or inside a loader that runs on the server. If that ever changes, switch to `createStore` and a context provider in `Providers.tsx`.

## Conventions (established in PR 1–2, followed afterwards)

- **Route config.** `src/routes.ts` declares every route with an explicit `id`, e.g. `layout('App.tsx', { id: 'app' }, [...])`. Existing `src/pages/*Page.tsx` files become the route modules, so no new pages directory is needed. Their props and loader args are typed with `./+types/<File>`.
- **Same hook names, new source.** Each store read hook is re-created in `src/hooks/` with the same name and return shape, but reads loader data instead: `useUser`, `useProfile`, `useHabits`, `useTraits`, `useOccurrences`, `useFlatOccurrences`, `useDayNotes`, `useWeekNotes`, `useMonthNotes`, `usePeriodNotes`, `useNotesByOccurrenceId`. The hook calls `useRouteLoaderData<typeof clientLoader>('<id>')`. In components, only the import moves from `@stores` to `@hooks`. Each hook is exported from `src/hooks/index.ts`, as CLAUDE.md requires for new hooks.
- **Derivations become pure utils.** `buildOccurrencesByDate` and `getOccurrencesInRange` (from `occurrences.store.ts`), `mergeNotes`, and the notes-by-occurrence and period filters (from `notes.store.ts`) move to `src/utils/` and are computed inside the `clientLoader`. Note: loader data can hold `ZonedDateTime` only while it comes from a client loader. A future server loader would have to return ISO strings.
- **Where mutations live.** A mutation whose UI belongs to one page goes on that page's `clientAction`. Branch on an `intent` field. A mutation whose UI is global (drawers, header) goes on a component-less resource route, `src/routes/resources/<domain>.ts` (`/resources/occurrences`, `/resources/notes`). That route can also have a `clientLoader` that fetchers call for drawer data.
- **Action result shape.** A new `src/utils/run-action.ts` wraps the existing `handleAsyncAction`, which keeps showing the toasts. It returns `{ ok: true } | { ok: false, error }` instead of rethrowing, so a failed mutation does not trigger the `ErrorBoundary`. The failure result has no 4xx status, so loaders still revalidate: a multi-step action can fail after some of its writes went through. Actions with a single write, or none, such as auth, can keep `data(…, { status: 400 })`. Complex payloads go through `fetcher.submit(json, { method: 'post', encType: 'application/json' })`. Photo uploads use `FormData`.
- **Cache invalidation happens in `clientAction`s.** This follows the docs' "Client-Side Caching" pattern. The range caches live in a module, e.g. `src/utils/data-cache.ts`, with `occurrencesCache` and `notesCache`. A `clearUserCaches()` function runs on sign-out.
- **Revalidation.** By default, the router re-runs the app layout loader on every navigation. To avoid that, the app layout exports `shouldRevalidate`. For plain GET navigations to a different URL it revalidates only while the app data is stale (`src/utils/app-revalidation.ts`). Submissions, same-URL navigations and explicit `revalidate()` calls mark the data stale and return `defaultShouldRevalidate`. The auth subscription also marks it stale before calling `revalidate()`. The `clientLoader` clears the mark only when a load finishes without being aborted. A revalidation that a navigation interrupts is therefore retried on the next navigation, not dropped. Mark the data stale wherever something else needs the app loader to refresh. Calendar routes keep the default behaviour, and cache hits keep it cheap. Pass `request.signal` into the Supabase queries (`.abortSignal()`). This replaces the hand-written `requestVersion`/`calendarRange` comparisons.
- **Temporary bridges.** Migrate writes first and reads second within each domain. While a domain's reads are still in Zustand, its new `clientAction` refreshes the old slice through `useBoundStore.getState()`, for example `getState().habitActions.fetchHabits()`. The PR that moves the reads deletes those lines and the slice. Mark every bridge with a block comment `/* Bridge: remove with <slice> */` so the remaining ones are easy to grep.

## PR sequence

### Phase 0 – Route tree

**PR 1 – Real route modules (no behaviour change)** – done on `refactor/route-modules`

- `src/routes.ts`: the landing index, plus `layout('App.tsx', { id: 'app' }, [...])` holding every route from the old `AppRoutes.tsx`, with the same paths and optional segments. Every route has an explicit id.
- `App.tsx` renders `<Outlet />`. `AppRoutes.tsx` is deleted. The `@pages` barrel exports only `ErrorFallbackPage`, so route modules are not pulled into other chunks.
- `/account` and the catch-all are component routes (`AccountRedirect.tsx`, `FallbackRedirect.tsx`) that render `<Navigate>`. They do not use a `clientLoader` redirect, for two reasons:
  - Loader `request.url` has the hash stripped (`createClientSideRequest` → `stripHashFromPath`). `/account` has to forward the Supabase auth tokens in the hash.
  - The server treats a module with no default export and no `ErrorBoundary` as a resource route. A document request to it, which the catch-all receives, returns 400 when there is no server `loader`.
- Spike result for component-less modules that only export `clientLoader`/`clientAction`:
  - Typegen and `yarn build` accept them. The client manifest marks them `hasClientLoader`/`hasClientAction` with `hasDefaultExport: false`.
  - In the framework client router, built the same way as `HydratedRouter` (`UNSAFE_createClientRoutes` plus the single-fetch data strategy), `fetcher.load` runs the `clientLoader` with search params.
  - `fetcher.submit` with `encType: 'application/json'` runs the `clientAction`, and active route loaders revalidate afterwards.
  - Lazy route discovery (`/__manifest`) serves the route.
  - A direct document GET returns 400. That is acceptable, because `/resources/*` is reached only through fetchers.
  - Not covered: a run in a real browser.

### Phase 1 – Session and auth

**PR 2 – Session in the app layout** – done on `refactor/session-loader`

- `src/utils/route-context.ts`: `userContext` (typed from `getSession`).
- `App.tsx` exports:
  - `clientMiddleware`, which calls `getSession()` and sets `userContext`.
  - `clientLoader`, which returns `{ user, profile }`.
  - `HydrateFallback`, the "We're preparing the app" screen.
  - `ErrorBoundary`, which renders `ErrorFallbackPage` with its generic title. It now also catches render errors from child pages, so the old session-specific title would be misleading.
  - `shouldRevalidate`, as described in Conventions.
- `useSession` is replaced by `useAuthSubscription(user)`. It keeps the Rollbar person effect and calls `revalidate()` only when the session's user id differs from the loader's, or on `USER_UPDATED`. Token refreshes and tab-focus `SIGNED_IN` events for the same user do nothing.
- `useUser`/`useProfile` live in `src/hooks/` and read `'app'` loader data through `useAppLoaderData`. `fetchProfile`, `useUser` and `useProfile` are removed from `user.store.ts`.
- Bridges:
  - `App` calls `setUser(user)` in an effect, for the store subscription and the data slices.
  - `SettingsPage` and `useAuthSearchParams` call `revalidate()` after the store's `updateProfile`.
- The `Root` overlay shows only while navigating into the app, i.e. while the `app` route is not yet matched.
- Changed from the plan:
  - `profileContext` and `clearUserCaches()` are deferred to the PRs that need them (PR 9 and PR 7). Until then the store subscription still clears the slices on sign-out.
- Verified with the framework client router and stub modules:
  - The middleware runs during hydration, and both the app `clientLoader` and child loaders see `userContext`.
  - A plain navigation runs the middleware but skips the app loader.
  - `revalidate()` and fetcher submissions re-run the app loader.
  - A sign-out revalidation or post-submit revalidation that a navigation interrupts still refreshes the app loader. This was a review finding on #488: the first version of `shouldRevalidate` dropped these.
- `entry.client.tsx` passes `onError` to `HydratedRouter` and reports errors caught by route boundaries to Rollbar. Route error responses, such as thrown 404s, are not reported. Before this, route render errors stopped at the router's boundaries and never reached `RollbarErrorBoundary`. That gap dates back to the switch to framework mode.

**PR 3 – Auth pages use `clientAction`s** – done on `refactor/auth-actions`

- `LoginPage`, `RegisterPage`, `AnonymousLoginPage`, `ResetPasswordPage`:
  - Each has a `clientAction` that reads the submitted `FormData` and calls the existing service: `signIn`, `signUp`/`convertAnonymousUser`, `signInAnonymously` or `sendPasswordResetEmail`. On success it shows the same toast as before and `redirect()`s to the same place.
  - On failure the action shows the error toast and returns `data({ error }, { status: 400 })`, so nothing revalidates.
  - The `if (user) <Navigate replace>` checks became `clientLoader`s that read `userContext` and `throw replace('/calendar')`. `RegisterPage` returns `{ isAnonymousUser }` instead.
  - Since #491, a successful login, anonymous login or anonymous-account conversion redirects to `/calendar`, not the landing page. So do signed-in visits to the auth pages.
  - The first day of the week still comes from `useFirstDayOfWeek`. It is posted as a hidden field and validated with `parseDayOfWeek`.
- `AuthForm` renders `<Form method="post">` and accepts extra hidden fields as `children`. Its `onSubmit` prop is gone, and the Google button stays a plain `type="button"`.
- `useIsSubmitting()` (in `@hooks`) compares `useNavigation().formAction` with `useFormAction()`. It stays `true` while the redirect after a successful action loads.
- `OAuthConsentPage`:
  - It used to load the authorization details in an effect. Now a `clientLoader` handles three cases: a missing `authorization_id` throws a 400, a signed-out user is redirected to `/settings?returnTo=…`, and an existing consent is sent to the client with `redirectDocument`.
  - Approve and deny are a `<Form>` with two `decision` submit buttons, handled by a `clientAction` that `redirectDocument`s to the client. Failures come back as `actionData.error` and render inline. Load errors render in the route's `ErrorBoundary`.
  - The Supabase calls moved to `src/services/oauth.service.ts`.
  - Pre-existing gap: nothing reads `returnTo` yet.
- Tests: `AuthForm` runs through `createRoutesStub` and checks that the fields reach the route action. The loader and action branches are covered for login, register and consent (`tests/makeRouteArgs.ts` builds the arguments).

**PR 4 – Settings route** – done on `refactor/settings-action`

- `SettingsPage` `clientAction` handles the intents `update-profile`, `update-user`, `delete-account`, `link-identity`, `unlink-identity` and `sync-email`.
  - The user comes from `userContext`. Each intent keeps its previous toasts. Failures return `data({ error, intent, ok: false }, { status: 400 })`.
  - `update-profile` and `update-user` patch only the fields that were submitted, and the page still submits only the fields that changed.
  - `delete-account` redirects to `/login`.
  - Unknown intents and signed-out requests get a 400.
- The page submits through one `useFetcher`, so it stays put and `isUpdating` is `fetcher.state !== 'idle'`. After every submission the app loader returns a fresh profile, so the existing `[profile]` effect resets the general and security fields. The password is cleared after a successful `update-user`.
- `ConnectedAccounts`:
  - Its identities now come from the settings `clientLoader` as props, instead of an effect with a spinner.
  - A failed load renders inline, not as a toast, so the page stays usable.
  - Link and unlink use its own fetcher. Unlink sends the `identity_id`, and the action finds that identity again before unlinking. Revalidation refreshes the list afterwards.
- `useAuthSearchParams` stays an effect. Its email-change sync is now `fetcher.submit({ intent: 'sync-email' })`, and the PR 2 `revalidate()` bridges are gone.
- `user.store.ts` keeps only `user` and `setUser`, for the PR 2 bridge in `App`. `profile`, `updateProfile`, `updateUser`, `deleteUser` and `clearProfile` are removed.
- Tests cover the settings loader and action branches, and check that `ConnectedAccounts` link/unlink submit to `/settings`.

### Phase 2 – Habits and traits

**PRs 5 + 6 – Habits and traits through loaders and actions** – done together on `refactor/habits-loaders`

- **Reads**
  - The app layout `clientLoader` also returns `habits` and `traits`, keyed by id, loaded in parallel with the profile.
  - `useHabits`/`useTraits` live in `src/hooks/` and read that data. They return a stable empty object when signed out.
  - `/habits` `clientLoader` returns `habitsStats`: `listHabitIds()` then `getHabitsStats()`. A failure is reported to Rollbar and the table renders without stats, as before. `HabitsTable` takes `habitsStats` as a prop, and its effect is gone.
  - `/habits/:habitId` `clientLoader` uses `getHabit`, which now returns `null` when there is no row. It throws a 404, and the route `ErrorBoundary` renders the "Habit not found" alert. `HabitDetails` is keyed by habit id, so its local edit state resets when you switch habits.
- **Mutations.** They go through `useActionFetcher(onSuccess)` (`src/hooks/use-action-fetcher.ts`), a `useFetcher` that runs `onSuccess` once an action returns `{ ok: true }`. Components use it to close modals or editors. Actions wrap their work in `runAction(promise, actionType)` (`src/utils/run-action.ts`), which keeps the `handleAsyncAction` toasts and returns `{ ok: true }` or `{ error, ok: false }`. The failure has no 4xx status, so partial writes still revalidate.
  - Shared fetchers block a new submission while one is pending. Otherwise a second submission interrupts the first, and the first one's writes are never revalidated. For example, `HabitsTable` disables the delete buttons while a delete is running.
  - `/habits` `clientAction`:
    - `create-habit` is multipart `FormData`, because of the icon file. Metric definitions travel as a JSON field.
    - `create-trait` is JSON.
  - `/habits/:habitId` `clientAction` takes the JSON `HabitDetailsSubmission` union (`src/models/habit-submission.model.ts`): `update-habit`, `delete-habit` (with photo and icon cleanup), `save-metrics` (remove/add/update from the form flags), `add-stock`, `update-stock` (optionally replacing the metric defaults) and `remove-stock`. The icon upload is multipart `FormData`.
  - Habit-scoped UI on any page submits with an explicit `action: /habits/<id>`. That covers `HabitsTable`'s delete and `HabitIcon` in the table.
  - Stock metric-default values go through `pickDefinedValues`, because JSON submissions can't contain `undefined` record values.
  - Files are detected with `typeof value !== 'string'`, not `instanceof File`, which also holds across realms in tests.
- **Calendar filters.** They store `hiddenHabitIds`/`hiddenTraitIds`. `CalendarFilters` computes the selected ids as all ids minus the hidden ones, and `MonthCalendarGrid` filters out the hidden ones. The `['']` sentinel and the filter writes from the store slices are gone.
- **Store.** `habits.store.ts`, `traits.store.ts` and `stocks.store.ts` are deleted. `metrics.store.ts` keeps only the occurrence metric-value actions. The store subscription no longer fetches or clears habits and traits.
- **Bridges until Phase 3**
  - `HabitDetailsPage` invalidates the store occurrences cache and refetches after a habit update, icon change, deletion or metric-definition save. It does not empty the calendar first, and a failed refetch is reported to Rollbar while the previous occurrences stay visible. This replaces the in-place patching in `metrics.store.ts`, and also refreshes chips after renames and deletes, which the old code did not.
  - `OccurrenceCreate/UpdateFormContainer` call `patchStock` directly and then `markAppDataStale()` + `revalidate()`, in place of `updateStock`/`refreshHabitStocks`.
- **Tests**
  - Loader and action tests for `/habits` and `/habits/:habitId`.
  - `HabitsTable.test.tsx` renders through `createRoutesStub` and runs again. It had been skipped since the HeroUI v3 migration.

### Phase 3 – Calendar, drawers, notes

**PR 7 – Occurrence mutations → `/resources/occurrences`** – done on `refactor/occurrence-actions`

- `src/routes/resources/occurrences.ts` is a component-less route under the app layout, so its action gets `userContext` from the layout middleware.
  - `create` and `update` are multipart. The form values go as a `values` JSON field, built by `toOccurrenceFormData`, and the photos as `photos` files.
  - `delete`, `remove-metric-value` and `remove-photo` are JSON (`OccurrenceSubmission` in `src/models/occurrence-submission.model.ts`). `OccurrenceFormValues` moved there too.
  - All the orchestration moved out of the containers: photo upload, cost, the occurrence row, note, metric values, the stock-usage diff and depletion.
  - The action loads the habit's stocks (for the cost) and, for update/delete/remove-photo, the current occurrence with the new `getOccurrence`. It no longer trusts the drawer's snapshot.
  - The cost lives in `calculateOccurrenceCost`. Stocks with zero `totalItems` are skipped on update as well; before, only create skipped them.
- The create/update containers use `useActionFetcher(closeOccurrenceDrawer)`, and `isSaving` comes from the fetcher.
  - Photo removal uses `useSubmit` with a `fetcherKey` per photo, so quick successive removals don't interrupt each other. It has no success toast, because `SignedImageViewer` already shows one.
  - The drawer's delete and `OccurrenceListItem`'s metric-value removal each use a fetcher. They ignore a new request while one is pending.
- `occurrenceDrawer.occurrenceToEdit` is now `occurrenceIdToEdit`. `useOccurrenceToEdit()` resolves it from the store occurrences until PR 9.
  - The update container keeps the occurrence it first loaded as the draft source until the edited id changes, so refreshes after a photo removal don't wipe unsaved edits. Only the live `photoPaths` reach the form, through a `photoPaths` prop.
- Writes to `photo_paths` (remove-photo, and the update's own patch) go through `writePhotoPaths`. It re-reads the row and queues the writes per occurrence, so concurrent removals can't restore a deleted file's path.
- Photo uploads keep the old lenient behaviour: `uploadImages` toasts any failed files and the entry saves with the photos that did upload.
- Habit stock counts refresh through app-loader revalidation after every occurrence action. That now includes deletes, which used to leave the counts stale.
- Store: `metrics.store.ts` is deleted, because metric values go through the services. `addOccurrence`, `updateOccurrence` and `removeOccurrence` are removed from the occurrences slice.
- Bridges:
  - `refreshStoreOccurrences()` (in `occurrences.store.ts`, shared with `HabitDetailsPage`) invalidates the slice's cache and refetches the current range. The calendar is not emptied first, and failures go to Rollbar. It runs in `finally`, so an action that fails after some of its writes still refreshes the calendar.
  - The occurrence note is still saved through `useBoundStore.getState().noteActions` until PR 8.
- Changed from the plan:
  - The range caches stay inside the slices.
  - `clearUserCaches()` waits for PR 9, when the caches move out with the reads.
- Tests cover every intent of the resource action, and `calculateOccurrenceCost` has its own tests.

**PRs 8 + 9 – Notes resource route and calendar loaders** – done together on `refactor/calendar-loaders`

- **Calendar loader.** The three calendar routes now sit under a parent `calendar` route (`src/pages/CalendarLayout.tsx`, id `calendar`) with one `clientLoader`. This replaces the planned loader per view.
  - The loader reads the view from the URL and the date from the child params. Parent loaders receive child params, which was checked with the framework client router.
  - It computes the range with `getFocusedCalendarDate`/`getCalendarRange` (`src/utils/calendar-range.ts`). The locale is `navigator.language`, and the first day of the week comes from `profileContext`, falling back to the locale.
  - `/calendar` without a view redirects to `/calendar/month`. The route keeps a pass-through component, so a direct document request to `/calendar` (the OAuth and post-login target) still renders.
  - Its `shouldRevalidate` also re-runs on any path change, and an `ErrorBoundary` keeps a calendar load failure inside the app shell.
  - This fixes an old bug: the day and week views without date params never pushed a range, so they never loaded data.
- **Calendar data.** The range caches moved out of the slices into `src/services/calendar-data.service.ts`.
  - `loadCalendarData(range)` loads occurrences and notes through the caches. It used to prefetch the sibling ranges too; that was removed (see "Calendar load timeouts" under known issues).
  - `createCalendarData` returns `occurrences`, `occurrencesByDate`, `periodNotes`/`dayNotes`/`weekNotes`/`monthNotes` and `notesByOccurrenceId`, computed once per load.
  - `request.signal` is not passed down, because cached requests are shared with prefetches.
- **Hooks.**
  - Components read `useCalendarData()` (`src/hooks/use-calendar-data.ts`). It returns empty data outside the calendar, so the drawers, chips and trait preview work on any page.
  - `useOccurrenceToEdit()` moved to `@hooks` and resolves the edited id from that data.
  - No fallback `fetcher.load` was added for the occurrence drawer, because its day view only opens from calendar cells.
- **Profile.** The app layout middleware sets `profileContext` from a per-user memo. It refetches the profile while the app data is stale (`isAppDataStale()`), so profile edits still show up. The app `clientLoader` reads the profile from that context instead of fetching it again.
- **`/resources/notes`** (`src/routes/resources/notes.ts`).
  - The `clientLoader` returns the note of `?kind=&date=` through the new `getPeriodNote`.
  - The `clientAction` takes the JSON `NoteSubmission` (`create`/`update`/`delete`) and invalidates the notes cache in `finally`.
  - `NoteDrawer` loads its note with `useFetcher().load()` whenever the period changes, so a note opened from the header on any page is found. It only trusts loaded data that matches the current period, and blocks saving while the note is loading. It saves and deletes through `useActionFetcher`.
- **Occurrence and habit actions.** They save occurrence notes through the note services, and `clearCalendarData()` in `finally` replaces the `refreshStoreOccurrences` bridge.
- **Store.**
  - `occurrences.store.ts` is deleted, along with `calendarRange`/`changeCalendarRange`, the bound-store subscription and `subscribeWithSelector`.
  - `user.store.ts` and the `setUser` bridge in `App` are deleted early, since nothing reads them any more (planned for PR 11).
  - `useAuthSubscription` now does the per-user cleanup when the signed-in user changes: `clearCalendarData()` plus clearing the notes list (the planned `clearUserCaches()`).
  - `notes.store.ts` keeps only the notes-list half until PR 10. Note-changing actions call the `refreshStoreNotesList()` bridge, which refetches page 0 if the list was loaded.
- **Tests** cover the range util, the calendar loader, the notes resource loader and action, and the calendar data service. The other tests were updated to the new hooks.

**PR 10 – Notes page** – done with PR 11 on `refactor/notes-loader-cleanup`

- The loaded page count lives in the URL. `/notes?pages=N` makes the `clientLoader` fetch the first `N × 20` notes (`listAllNotes({ limit: 20 * N, page: 0 })`) and return `{ notes, hasMore, pageCount }`.
- When the list is scrolled to the bottom, `NotesList` calls `setSearchParams({ pages: N + 1 }, { replace: true, preventScrollReset: true })`. Its pending state comes from `useNavigation()`.
- This replaces the planned fetcher-plus-local-state pagination. Revalidation after a note change reloads exactly what is on screen, with no merge logic and no jump back to page one, and the URL keeps the position on reload or back. The cost is that "load more" re-fetches earlier pages; see Future work. (Replaced by keyset pagination, §4.)
- The route has an `ErrorBoundary`. `notes.store.ts` and the `refreshStoreNotesList` bridge are deleted.
- `NotesList.test.tsx` renders through `createRoutesStub`, and `NotesPage.test.tsx` covers the loader.

### Phase 4 – Cleanup

**PR 11 – Shrink the store and update docs** – done with PR 10

- `bound.store.ts` composes only the `ui` and `theme` slices, and `devtools` is enabled only in development. `subscribeWithSelector`, the store subscription and the `user` bridge were already gone in PR 9. Nothing in `src/` matches `Bridge:` any more.
- The remaining store-dependent tests (`ThemeToggle`, `ConfirmationDialog`, `SignedImageViewer`, `HabitsTable`) only touch UI slices, so they keep their UI-only store setup.
- `CLAUDE.md`/`AGENTS.md` describe the new data and state pattern, the route and resource directories, and the route testing approach. `docs/METRICS.md`, `docs/STOCKS.md` and `docs/COSTS.md` describe the loader/action data flows. The README describes what React Router and Zustand each do.

## Risks to watch

- Component-less client resource routes: verified by the PR 1 spike, and in production since PR 7.
- Revalidation load on the app layout. Every submission and search-param change re-runs the profile, habits and traits queries, in the same data request as the page's own loaders. If that becomes too much, add a `shouldRevalidate` that skips `/resources/notes` submissions; skipping search-param changes there would also skip revalidations that a navigation interrupted.
- `react-router:split-route-modules` logs `SOURCEMAP_BROKEN` warnings for route modules with split client exports (seen since PR 2). Check that Rollbar stack traces for those chunks still map back to the source.
- `HydrateFallback` on every hard load of an app route. Since server loaders, it is the app-shell skeleton and the data streams into the same response, but the UI still renders in the browser until the time-zone-safe server rendering (Future work §1) lands.
- Moving the filter representation (PR 6) reset every user's current selection once. That was accepted, because filters were not persisted.
- Auth cookies (since cookie sessions). The session is split into cookie chunks of about 3 KB each, and they are sent with every request to the domain, static assets included. The `localStorage` migration in `supabase-client.ts` should be removed after a while. A user whose stored session is never migrated is signed out, and for an anonymous user that means losing their data.

## Verification (every PR)

- `yarn typecheck` (runs `react-router typegen`), `yarn eslint:check`, `yarn prettier:check`, `yarn test`, `yarn build`.
- Manual check by the user in `yarn dev` / the Vercel preview, for the flows the PR touches: sign in and out, including anonymous; month/week/day navigation (instant on cache hits, sibling prefetch visible in the network tab); creating, editing and deleting an occurrence with photos, metrics and stocks; adding, editing and deleting a note from the calendar and the header; habit CRUD, metric definitions and stocks; notes infinite scroll; settings updates. Browser verification is not run by Claude unless you ask.
- After PR 9: grep confirms no `@stores` import remains outside `ui`/`theme` hooks.

## Future work: full-stack React Router

Everything below is follow-up work beyond the 11 planned PRs, roughly in priority order. §1 unlocks most of the rest. Each bullet should fit in one PR unless noted otherwise.

### 1. Move data loading and mutations to the server

The app already runs React Router with `ssr: true` on Vercel, but every app route only server-renders a `HydrateFallback`, because all data still loads in `clientLoader`s. The session used to live in `localStorage`. It is in cookies now (first bullet), which unlocks real SSR, progressive enhancement, prefetching and streaming.

- **Cookie sessions** – done on `refactor/cookie-sessions`. Switch to `@supabase/ssr`:
  - Use `createBrowserClient` in the browser, which keeps the session in cookies.
  - Create a `createServerClient` per request in a server `middleware`, reading the `Cookie` header and writing refreshed tokens through `Set-Cookie` on the response.
  - Replace the `supabaseClient` singleton in services with a client passed in, or read from a `supabaseContext`.
  - Both clients use the publishable key, so Row Level Security applies to every request. The secret key belongs only to the server-only admin client (`getSupabaseAdminClient` in `src/utils/supabase-admin.server.ts`), never to the per-request client.
  - **As built:**
    - `supabaseContext` (`src/utils/route-context.ts`) holds the client for a request. The `app` layout sets it in both places: its `clientMiddleware` uses the browser client, and its server `middleware` (`supabaseMiddleware`, `src/utils/supabase-middleware.ts`) creates a server client per request.
    - Every service takes the client (`TypedSupabaseClient`, `src/models/supabase.model.ts`) as its first argument. Loaders and actions pass `context.get(supabaseContext)`.
    - Components and hooks that still call Supabase directly use `getSupabaseBrowserClient()` (`src/utils/supabase-client.ts`). That covers Google sign-in, sign-out, signed photo URLs, photo deletion, the latest-occurrence lookup and the auth subscription. `createBrowserClient` already returns one shared client per page.
    - `getPublicUrl` builds the URL from `SUPABASE_URL` without a client, so it can render on the server. A test checks it against supabase-js.
    - The server middleware does not call `getClaims()` up front. Nothing on the server reads the session yet, so a document request skips that Auth round trip. The first server code that asks for the user refreshes the token, and the middleware appends the cookies and no-cache headers that the refresh writes after `next()`. The server auth middleware step below should call `getClaims()`.
    - **Session migration.** `loadSupabaseBrowserClient()` runs in the app `clientMiddleware`. Once per page load, it moves a session from the old `localStorage` entry into the cookies with `setSession`. Without it every user would be signed out, and anonymous users would lose their data. A network failure keeps the entry for the next page load; any other failure drops it. Delete this code once few unmigrated sessions remain.
    - **Landing page.** It sits outside the app layout and decides between signed-in and signed-out actions with `hasBrowserSession()`, in an effect so prerendering never runs it. The helper migrates a legacy session first, then reads the cookie client's session. A legacy entry that could not be moved yet still counts as signed in.
    - **PKCE.** `createBrowserClient` always uses the PKCE flow. Google sign-in and identity linking come back with `?code=`, and the browser client exchanges it on page load.
    - **Email links** (sign-up confirmation, anonymous-account conversion, password reset, email change) now sign the user in only in the browser that requested them, because only that browser holds the code verifier. Opened anywhere else, the email is still confirmed, but the user has to log in. The hash-token branch of `useAuthSearchParams` stays for links sent before the switch.
    - **Tests.** `makeRouteArgs()` puts `testSupabaseClient` into `supabaseContext`, and route tests expect it as the first service argument. New tests cover the server middleware, the session migration and `getPublicUrl`. In test mode, `vite.config.ts` defines placeholder `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` values (`TEST_ENV`).
    - **Verified:** the production server build renders `/calendar/month`, `/settings` and `/login` with the new middleware (200, the `HydrateFallback`, no `Set-Cookie`). The client bundle grows by about 16 KB minified (`@supabase/ssr` and `cookie`).
    - **Not verified:** a run in a real browser. That covers sign-in (password, anonymous, Google), sign-out, email links, and an existing `localStorage` session moving into cookies.
- **Auth callback route** – done on `refactor/auth-callback`. Add a `/auth/callback` route whose `loader` runs `exchangeCodeForSession` (PKCE) and redirects. It replaces:
  - the hash-token handling in `useAuthSearchParams`, which is still an effect;
  - `AccountRedirect`'s hash forwarding;
  - the email-confirmation, password-reset and email-change redirects to `/settings`.
  - To make email links work in any browser again, switch the Supabase email templates to `{{ .TokenHash }}` links and call `verifyOtp({ token_hash, type })` in the callback `loader`. A PKCE `code` can only be exchanged by the browser that holds the code verifier.
  - **As built:**
    - `src/pages/AuthCallbackPage.tsx` sits under the `app` layout, so the layout's server `middleware` gives its `loader` the per-request server client.
      - With a `code` (Google sign-in, Google linking, and email links from the default templates), the `loader` calls `exchangeCodeForSession`.
      - With a `token_hash` and a known `type`, it calls `verifyOtp`.
      - On success it redirects to `next`, and the middleware attaches the session cookies. `getSafeRedirectPath` (`src/utils/get-safe-redirect-path.ts`) keeps `next` on the same origin and falls back to `/calendar`.
      - A provider error (`error_description`), a failed exchange or an incomplete link renders an error alert with status 400.
    - `signInWithGoogle` and `linkGoogleIdentity` redirect to `/auth/callback?next=…`.
    - **Email redirects** (`emailRedirectTo`, the password-reset `redirectTo`) stay the final page, such as `/settings?emailConfirmed=true`. The template sends the email link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=…&next={{ .RedirectTo }}`, so the server verifies it in any browser. (Changed by the server auth guard below: email redirects now go through `/auth/callback` too.)
      - The local templates are in `supabase/templates/`: `email` for sign-up, `recovery`, and `email_change`. The anonymous-account conversion also uses `email_change`.
      - The local `site_url` lost its trailing slash so `{{ .SiteURL }}/auth/callback` has no double slash.
      - Until the production templates change, email links still arrive as `?code=` on the final page, and the browser client exchanges them in the same browser, as before.
    - The email-change redirect is now just `/settings?emailChangeConfirmed=true`. That fixes the `[object Object]` URL from Known issues.
    - `useAuthSearchParams` no longer reads tokens from the hash. It only shows the toasts, now saying "logged in" only when a user is signed in, and keeps the `sync-email` submission. (Since the server auth guard, `/settings` always has a user, so the toasts always say "logged in" again.)
    - `/account` is a server `loader` that redirects to `/settings` with the same search. On an HTTP redirect, the browser keeps the hash.
    - **Tests** cover the callback `loader` (code, token hash, same-origin `next`, provider and exchange errors, incomplete links), `getSafeRedirectPath` and the `/account` redirect.
    - **Verified against local Supabase**, without a browser, through the production server build:
      - A `token_hash` recovery link from `auth.admin.generateLink` redirected to `/settings?passwordReset=true` with the user's session cookie and no-store headers.
      - A PKCE recovery email read from Mailpit went through Supabase's `/verify` to `/auth/callback?…&code=`. The callback exchanged it, cleared the code-verifier cookie and redirected to `/settings` with the session cookie.
      - A reused code and a provider error returned 400.
      - `/account?emailConfirmed=true` returned a 302 to `/settings?emailConfirmed=true`.
    - **Not verified:** Google sign-in and linking in a real browser, and the production email templates.
    - **Rollout:**
      - Update the production email templates (Confirm signup, Reset password, Change email address) to the `token_hash` link above.
      - Allow `/auth/callback` as a redirect URL for every host that is not the Site URL host, for example Vercel previews.
- **Server auth middleware** – done on `refactor/server-auth-guard`. Add a server `middleware` on a pathless `authenticated` layout. It sets `userContext`/`profileContext` on the server and redirects signed-out visitors to `/login?returnTo=…`. Make the login and OAuth flows honour `returnTo`, which also closes the consent-page gap from PR 3.
  - **As built:**
    - `src/pages/AuthenticatedLayout.tsx` (id `authenticated`) wraps habits, habit details, notes, settings and OAuth consent. The calendar stays public, because the landing page offers it as a preview.
    - Its server `middleware` checks the session with `getSessionClaims()` (`getClaims()`) and redirects a signed-out document request to `getLoginPath()`, which is `/login?returnTo=<path and search>`, before any HTML renders. When Supabase Auth can't be reached it lets the request through, and the client guard decides.
    - Its `clientMiddleware` redirects a client-side navigation when `userContext` is empty. The layout has no server `loader`, so client navigations make no extra server request. The server middleware only runs for document requests.
    - It does not set `userContext`/`profileContext` on the server yet, because no server `loader` reads them. Step 4 adds that together with the server loaders.
    - **`returnTo`.** The login, register and anonymous-login pages go back to `returnTo` after a successful sign-in, and for visitors who are already signed in.
      - `getReturnToPath` keeps it on the same origin and falls back to `/calendar`.
      - Links between those pages keep it (`useAuthHref`), and a new sign-up's redirect to `/login` keeps the search.
      - Google sign-in passes it as `next` to `/auth/callback`.
      - The OAuth consent page's own redirect to `/settings?returnTo=…` is gone. Signed-out consent requests now go through `/login?returnTo=…`, which closes the PR 3 gap.
    - **Email redirects go through `/auth/callback?next=…` now.** With `/settings` guarded on the server, an email link from the default templates (which arrives as `/settings?…&code=…`) would be redirected to `/login` before the browser could exchange the code.
      - The callback exchanges the code on the server instead.
      - With token-hash templates, `next` is the email redirect, so it points back at the callback. The callback then follows the inner `next`.
    - **Landing page.**
      - The session state starts as unknown (`null`), so the prerendered page shows no session-dependent controls.
      - Once `hasBrowserSession()` resolves, the header's theme switcher and buttons fade in (`landing-fade-in`).
      - The hero call-to-action block grows in and slides down with the right content (`LandingReveal`: grid rows from `0fr` to `1fr` plus a slide). So do the lower anonymous call-to-action and the footer's auth links.
      - The header became a three-column grid, so the nav doesn't move when the controls appear.
      - With reduced motion, nothing animates.
    - **Tests** cover both guards, `getSessionClaims`, `getLoginPath`/`getReturnToPath`, `returnTo` on the auth pages, the nested callback `next`, and the landing page's three session states.
    - **Verified against local Supabase** through the production server build:
      - Signed-out `/habits`, `/settings?…` and `/oauth/consent?…` redirect to `/login?returnTo=…`, while `/calendar/month` and `/login` render.
      - A token-hash recovery link whose `next` is the email redirect lands on `/settings?passwordReset=true` with a session.
      - With that session's cookies, `/settings`, `/habits` and `/notes` render.
    - **Found:** the root "We're preparing the app" overlay has no CSS (`.loader-container` is not defined anywhere). So nothing visible happens while the app loads after clicking a link on the landing page. Step 4 replaces it.
- **Server loaders, route by route** – done on `refactor/server-loaders`. Convert `clientLoader` → `loader`: the app layout first, then habits, habit details, notes, settings and the calendar.
  - **Goal:** going from the landing page to the calendar should show the calendar shell at once. Today the browser waits for route discovery, the module downloads, the session, the profile, habits and traits, the `/calendar` → `/calendar/month` redirect and the entries, with no visible feedback. Plan:
    - one server round trip for the app data;
    - prefetching on the landing page's calendar links, pointing them straight at `/calendar/month`;
    - streamed calendar entries;
    - an app-shell skeleton as the pending UI and the `HydrateFallback`.
  - Rendering the app UI on the server needs a per-request time zone (for example a cookie) and locale first: about 20 calendar render paths call `getLocalTimeZone()`, and several hooks read `window` or `localStorage` while rendering.
  - For the calendar, use the docs' "Client-Side Caching" pattern: a server `loader` for the document request, plus a `clientLoader` (`hydrate = true`) that serves later navigations from the range cache and falls back to `serverLoader()`.
  - Drop `HydrateFallback` on converted routes.
  - **As built:**
    - **Session on the server.**
      - The `app` layout's server `middleware` verifies the session with `getSessionUser()`. That builds the user from the `getClaims()` claims, so no Auth request is needed when the project signs JWTs with asymmetric keys.
      - It sets `userContext`, plus a `profileContext` that loads the profile at most once per request, and only when a loader asks for it.
      - `SessionUser` is now `{ email, id, isAnonymous }` on both sides, the only fields the UI reads.
      - The authenticated layout's server guard reads that user instead of checking the session itself. It runs for document requests and for the guarded pages' data requests. A data request answers with React Router's encoded redirect (status 202).
    - **App layout.**
      - The server `loader` returns `{ appData }`, a promise of `{ user, profile, habits, traits }`, so a document request sends the HTML at once and streams the data after it.
      - The `clientLoader` (`hydrate = true`) waits for that promise, records the user's first day of the week for the calendar (`rememberCalendarFirstDayOfWeek`) and keeps the stale-data tracking.
      - The client middleware now only sets the browser client and the session user, which the client actions still need. Its per-user profile memo is gone.
    - **Calendar.**
      - The server `loader` computes the range from the URL, the profile's first day of the week, the `Accept-Language` locale and the `tz` cookie.
      - It returns the entries as a promise. `loadCalendarEntries` queries a day past each end of the range in UTC, so the result covers the range in every time zone.
      - The `clientLoader` serves the range from the browser's range cache once the first day of the week is known. Until then (on hydration, and when entering the app) it seeds the cache from `serverLoader()` with `primeCalendarData`, then reads the cache.
      - Month switching and sibling prefetch stay in the browser, as before.
      - The entries are not streamed to the UI separately, by request: the calendar still appears together with its entries, and the app-shell skeleton covers the wait.
    - **`tz` cookie.** `rememberTimeZone` (an inline script in the root layout) writes the browser's time zone on every page load. `getRequestTimeZone` reads it and falls back to UTC; `getRequestLocale` reads `Accept-Language`.
    - **Habits, habit details, notes, settings, OAuth consent** use server `loader`s. The habit stats RPC gets the request's time zone, where it used to take the browser's.
      - A failed stats load is logged with `console.error`, because Rollbar can't report from the server yet.
      - The login, register, anonymous-login and reset pages keep their `clientLoader`s, as do the `/resources/*` routes.
    - **Instant shell.**
      - `AppShellSkeleton` (a static header, sidebar and month grid with no dates or browser APIs) is the app layout's `HydrateFallback`.
      - It is also the pending UI while navigating into the app. It replaces the root overlay, which had lost its CSS.
      - The landing page's calendar links go straight to `/calendar/month` (no redirect hop) and carry `data-discover`. For signed-in visitors, the page renders `<PrefetchPageLinks page="/calendar/month" />` once the session is known, which preloads the app and calendar modules.
      - Their data can't be prefetched: React Router skips data prefetch for routes with a `clientLoader`, and both layouts need one.
    - **Still rendered in the browser.** The app layout keeps `HydrateFallback`. Server-rendering the UI still needs every `getLocalTimeZone()` render path to use the request's time zone (the cookie is there now), the request's locale, and SSR-safe sidebar and screen-size hooks.
    - **Rollbar** is disabled on the server (`enabled: typeof window !== 'undefined'`). It only has the client token, so every server report was rejected.
    - **Tests:**
      - The app layout's middleware, `loader` and `clientLoader`.
      - The calendar `loader` (range, profile week start, `tz` cookie, signed-out) and both `clientLoader` paths.
      - `loadCalendarEntries`, `primeCalendarData` and cache priming, the remembered first day of the week, the request preferences, `getSession`/`getSessionUser`, and the guards.
      - The converted pages' loader tests now call `loader`.
    - **Verified against local Supabase** through the production server build, with a throwaway user that has one habit and one occurrence:
      - A document request for `/calendar/month/2026/10/22` sends the skeleton with that habit and occurrence streamed into the HTML.
      - The calendar and app data requests return the range and the data.
      - `/habits` has its stats, and `/notes.data` loads.
      - Signed-out `/habits` gets a 302 and `/notes.data` a 202 redirect, both to `/login?returnTo=…`.
- **Server actions.** Convert `clientAction` → `action`. Toasts move to the component (from `fetcher.data`), because actions no longer run in the browser. `runAction` becomes a server helper that returns `{ ok, error }`.
  - **Planned steps:**
    1. Actions return their toasts instead of showing them (no behaviour change).
    2. Flash messages for the toasts shown before a redirect, and thin `clientAction` wrappers that await `serverAction()` and then clear the browser's calendar caches. Convert the habits, settings, notes and auth actions.
    3. Occurrences, once photos upload from the browser and `photo_paths` writes are atomic.
  - **Found while planning**, all blocking a plain conversion:
    - `clearCalendarData()`/`invalidateCalendarNotes()` run in the actions' `finally`. On the server they would clear a module cache shared by every request instead of the browser's cache.
    - Vercel functions accept request bodies up to about 4.5 MB, and one occurrence photo may be 5 MB. `uploadImage` also compresses with `browser-image-compression`.
    - `writePhotoPaths` serializes writes with a module-level `Map`. On the server it would be shared across users and still not order writes across instances. The `array_remove` RPC (§4 atomic writes) fixes it.
    - `addOccurrence` stores `getLocalTimeZone()` as the entry's time zone; the server needs the `tz` cookie.
    - `linkGoogleIdentity` redirects the browser to Google, so the `link-identity` intent has to stay in the browser.
    - Signing in on the server doesn't fire the browser's `onAuthStateChange`, which `useAuthSubscription` uses to clear the calendar cache when the user changes.
    - Rollbar is disabled on the server, so action errors only reach `console.error` until §7's `handleError`.
  - **Step 1 as built** (`refactor/action-toasts`):
    - `ActionResult` (`src/models/action-result.model.ts`) is `{ ok: true, toasts? }` or `{ ok: false, error, toasts? }`, with `ActionToast` as `{ title, description?, variant }`.
    - `runAction(promise, actionType, getExtraToasts?)` returns the standard success or error toast in the result and still reports failures to Rollbar. It absorbed `handleAsyncAction`, which is deleted. `getExtraToasts` adds toasts derived from the result, shown before the success toast.
    - `uploadImages` returns `{ paths, failedUploadErrors }` and no longer toasts. The occurrence action turns the failures into a "Failed to upload N photos" toast.
    - The settings action returns its success and failure toasts. `failAction(title, error)` builds the 400 result with a toast for the auth pages.
    - `useActionToasts(result)` shows a result's toasts once per new result. `useActionFetcher` calls it, so every fetcher that submits to an action now goes through `useActionFetcher`: `HabitsTable`, `HabitIcon`, `OccurrenceDrawer`, `OccurrenceListItem`, `ConnectedAccounts`, `useAuthSearchParams` and the settings page. The auth pages call it with `actionData`.
    - Toasts appear when the action result arrives, before revalidation finishes, as before.
    - **Still in actions:** the success toasts shown right before a `redirect()` (login, register, anonymous login, password reset, account deletion). They move with step 2's flash messages.
    - Tests: `useActionFetcher` (toasts shown once, `onSuccess`), the upload-failure toast, and the toasts in the notes, settings and register results.
  - **Step 2 as built** (`refactor/server-actions`):
    - **Server actions.** Login, register, anonymous login, password reset, settings, OAuth consent, `/habits`, `/habits/:habitId` and `/resources/notes` export a server `action`. `/resources/occurrences` stays a `clientAction` until step 3. The auth pages and `/resources/notes` keep their `clientLoader`s.
    - **Client wrappers.** `/habits/:habitId` and `/resources/notes` also export a `clientAction` that awaits `serverAction()` and clears the browser's calendar cache (`clearCalendarData`/`invalidateCalendarNotes`) in `finally`. It clears after every intent: reading the intent would consume the request body that `serverAction()` sends.
    - **Flash toasts.** `redirectWithToasts(url, toasts)` (`src/utils/flash-toasts.ts`) redirects with a `flash` cookie (HTTP-only, 60 seconds, unsigned, read back through a toast type guard). `flashMiddleware` in the app layout parses it into `flashContext`. The app `loader` takes the toasts and returns them as `toasts`, and the middleware clears the cookie only in a response whose loader took them, so a data request that skips the app loader keeps them. `App` shows them with `useActionToasts(loaderData)`. That covers login, register, anonymous login, password reset and account deletion; no action shows a toast itself any more.
    - **Callback URLs.** The user services that send email links (`signUp`, `convertAnonymousUser`, `updateUser`, `sendPasswordResetEmail`) take the request's `origin`, instead of reading `window.location.origin`. `signInWithGoogle` and `linkGoogleIdentity` take it too, from the browser.
    - **Google linking** left the settings action: `ConnectedAccounts` calls `linkGoogleIdentity` with the browser client, because it leaves the page for Google. It stays pending until the redirect and toasts a failure. The `link-identity` intent is gone.
    - **User changes.** `claimCalendarData(userId)` runs at the start of the calendar `clientLoader` and clears the range caches when they were filled for another user. Server sign-ins and account deletion send no auth event to the browser, so `useAuthSubscription` no longer sees every change. It still handles browser sign-outs.
    - Settings failures go to `console.error`, which replaces the Rollbar report for `sync-email`; Rollbar is disabled on the server (§7).
    - React Router rejects action requests whose `Origin` doesn't match the host (400). If a proxy ever changes the host, set `allowedActionOrigins` in `react-router.config.ts`.
    - **Tests** cover the flash cookie and middleware, both client wrappers, `claimCalendarData`, browser-side Google linking, the request origin in the auth and settings service calls, and the flash cookie on account deletion. The converted pages' action tests now call `action`.
    - **Verified against local Supabase** through the production server build, with a throwaway user:
      - Login: a wrong password returns 400 with its toast. A correct one returns the redirect to `returnTo` with the session and flash cookies. The next app data load returns "Welcome back!" and clears the cookie; a load without the app route keeps it.
      - Settings `update-profile`, trait creation, habit creation with an icon upload, habit update and deletion, and note creation all return `ok: true` with their toasts.
      - Register, anonymous login, password reset and account deletion redirect with their flash cookies. Account deletion also clears the session cookie and removes the user. The reset email's link points at the request origin's `/auth/callback`.
      - A cross-origin action POST is rejected.
    - **Not verified:** a run in a real browser, including Google linking and the toasts appearing.
  - **Step 3 as built** (`refactor/occurrence-server-action`):
    - **Server action.** `/resources/occurrences` exports a server `action`, plus a `clientAction` that awaits `serverAction()` and calls `clearCalendarData()` in `finally`, like habit details and notes.
    - **JSON only.** `create` and `update` are JSON now: `OccurrenceSaveSubmission` (`src/models/occurrence-submission.model.ts`) carries `values` (from `toOccurrenceValuesSubmission`, which replaced `toOccurrenceFormData`) and `photoPaths`. `update` also carries `occurrenceId` and `noteId`, now `null` instead of an empty string when there is no note.
    - **Photos upload from the browser.** `useOccurrenceFetcher(onSuccess)` (`src/hooks/use-occurrence-fetcher.ts`), used by both form containers, compresses and uploads the files with the browser client and `uploadImages`, toasts any failed files, then submits the paths. Its `isSaving` covers the upload and the submission. A pending save blocks another one. This keeps request bodies far below the server's limit and `browser-image-compression` in the browser.
    - **Paths are checked.** The action accepts only paths inside the user's own folder (`<userId>/…`) and fails before writing anything otherwise. Uploaded files of a save that fails afterwards stay in storage, as before.
    - **Atomic photo paths.** `add_occurrence_photo_paths(p_occurrence_id, p_photo_paths)` and `remove_occurrence_photo_path(p_occurrence_id, p_photo_path)` (`06_occurrences.sql`, migration `20261107210601_add_occurrence_photo_path_functions`) each change `photo_paths` in one `UPDATE`, storing `NULL` for an empty list. They are `SECURITY INVOKER` with an empty `search_path`, so the table's row level security still applies, and only `authenticated` and `service_role` may run them. `addOccurrencePhotoPaths`/`removeOccurrencePhotoPath` call them. The update patches the other fields without `photo_paths`, then appends the new paths. `writePhotoPaths` and its per-tab queue are gone.
    - **Time zone.** A new entry's `time_zone` comes from the `tz` cookie (`getRequestTimeZone`), not `getLocalTimeZone()`.
    - `runAction` lost its `getExtraToasts` parameter, which only the server-side upload toasts used. `remove-photo` failures go to `console.error`.
    - **Tests** cover every intent of the server action (the cookie time zone, foreign photo paths, the single-write photo removal), the cache wrapper, and `useOccurrenceFetcher` (browser upload, submitted paths, the failed-upload toast).
    - **Verified against local Supabase** through the production server build, with a throwaway user and files uploaded to storage the way the browser does:
      - Create stored the photo path and the cookie's `Europe/Berlin` time zone.
      - Update appended two paths and saved the edited note.
      - Two concurrent removals left exactly the remaining path, and removing the last path stored `NULL`.
      - A path outside the user's folder was rejected.
      - The functions refuse `anon` callers.
      - Delete removed the entry.
    - **Not verified:** a run in a real browser (compression, the upload toasts, the drawer closing).
- **Simplify revalidation** – done on `refactor/simplify-revalidation`. Revisit `shouldRevalidate` and the `markAppDataStale` machinery once server loaders use the default revalidation. Keep explicit `shouldRevalidate` only where a loader is expensive.
  - **As built:**
    - **Why the machinery could go.** React Router 8.5 marks every loader for revalidation from the start of any submission, fetcher action or `revalidate()` until the next load completes (`isRevalidationRequired`, set by `interruptActiveLoads`). A navigation that interrupts a revalidation therefore reloads the app layout by default. That was the only job left for the stale-data counter, which dated from #488. Checked with a memory router and a pathless layout loader:
      - A plain path change didn't reload it.
      - A search-param change, a fetcher action, and a navigation interrupting a fetcher revalidation or `revalidate()` all did, and the final data came from a load that wasn't aborted.
    - **App layout.** `shouldRevalidate` and `src/utils/app-revalidation.ts` (`markAppDataStale`, `isAppDataStale`, `trackAppDataLoad`) are deleted, and the app layout uses the default revalidation. `useAuthSubscription` only calls `revalidate()`. The one behaviour change: search-param changes now reload the app data too, which means every page of the notes list's infinite scroll. That runs in the same data request as the notes loader. (Gone since keyset pagination, §4: loading more no longer changes the URL.)
    - **Calendar layout.** Its `shouldRevalidate` stays. By default a parent reloads only when its own path changes, so switching the view or date in the child path wouldn't reload the range. The range cache keeps it cheap.
    - **Settings.** `useAuthSearchParams` called `setSearchParams({})` on every settings visit, even without auth params. That same-URL navigation reloaded every loader on the page, the identities included. It now returns early without params and clears them with `replace`, so the back button doesn't show the toast again.
    - **Tests** cover the calendar `shouldRevalidate` and `useAuthSearchParams`; the settings loader test fails against the previous hook. The `app-revalidation` tests are deleted with the module.
    - **Not verified:** a run in a real browser.
    - **Corrected later** (`fix/app-layout-revalidation`): the memory-router check above follows data-mode rules. In framework mode with SSR, single fetch revalidates every loader on every navigation (`singleFetchLoaderNavigationStrategy` calls `shouldCallHandler(true)` for any navigation that isn't a failed action), so the app layout reloaded its profile, habits and traits on every path change. See §9.
- ~~**Decision point.** If the app stays client-only instead, switch to `ssr: false` (SPA mode) with the landing page pre-rendered.~~ Settled by server loaders: the server now loads the data and streams it with the app shell.

### 2. Progressive enhancement and forms

The app layout still server-renders only its `HydrateFallback` (§1, server loaders), so no app form can work before JavaScript loads yet. Until the app UI renders on the server, the form work in this section pays off as server-side validation with field errors and less form state in components, not as progressive enhancement. Planned PRs: type-safe `href()`, then the settings, trait and note forms, then the habit and stock forms.

- Replace `fetcher.submit(json)` with `<Form>`/`<fetcher.Form>` and named inputs wherever a form maps to flat fields: the settings general and security forms, the trait modal, the note drawer, inline habit edits and the stock forms. With server actions (§1) these work before JavaScript loads.
- Validate in actions and return field errors with `data({ errors }, { status: 400 })`, rendered from `actionData`/`fetcher.data`. That makes the duplicated client checks unnecessary, such as the required habit name and stock quantity rules.
- **Settings, trait and note forms** (the first two bullets) – shipped in #511.
  - **As built:**
    - **Shared pieces.**
      - `ActionForm` (`src/components/common/ActionForm.tsx`) is HeroUI's `Form` rendering a `fetcher.Form` through its `render` prop. It posts the named fields to the given action and passes the result's `fieldErrors` to `validationErrors`. React Aria shows each message in the field's `<FieldError />` and clears it once that field is edited.
      - `ActionResult` failures can carry `fieldErrors` (`FieldErrors`, keyed by field name).
      - Validators collect messages and call `assertValidFields`, which throws a `FieldValidationError` before anything is written. `runAction` and the settings action return it as `failValidation(fieldErrors)`: a 400 without a toast, so loaders don't revalidate. `getFormText` reads a trimmed text field.
      - The currency list moved to `CURRENCIES` in `@const`.
    - **Settings.** The general and security forms are `ActionForm`s with hidden `intent` inputs. Their submit handlers, which picked out the changed fields, are gone.
      - `update-profile` accepts only `sun`/`mon` and the listed currencies, and trims the name.
      - `update-user` checks the email format and a password of at least 6 characters (Supabase's default), and sends only attributes that change: an unchanged email no longer goes to Supabase. With nothing to change it returns `ok` without a toast.
      - `PasswordInput` has a `<FieldError />`.
    - **Trait modal.** The whole dialog body is an `ActionForm` (`className="contents"`, so the modal layout doesn't change) that posts `intent=create-trait`, `name`, `description` and `color` to `/habits`.
      - The action now reads `create-trait` from form data instead of JSON, and requires a label and a 6-digit hex color (with or without `#`). `HabitsSubmission` is deleted.
      - Typing in the hex field used to drop the `#` and then the first digit; it now keeps the `#`.
    - **Note drawer.** The drawer's form is an `ActionForm` with hidden `intent`, `noteId`, `periodKind` and `periodDate` inputs, and the content's `<FieldError />`. Cmd/Ctrl+Enter calls `requestSubmit()`, and `onSubmit` cancels when there is nothing to save. Removal posts form fields too.
      - `/resources/notes` reads form data instead of JSON, trims the content, and rejects a blank note with a field error. It fails an invalid period, a missing note id or an unknown intent without writing. `NoteSubmission` and `src/models/note-submission.model.ts` are deleted.
    - **Still client-only checks** that disable the submit buttons (unchanged values, empty note) stay as UX. The server is the source of truth.
    - **Tests** cover `ActionForm` (fields posted, errors shown), the settings forms rendered for real (the selects post their values, field errors show), the trait modal, and the new action validation for settings, traits and notes.
    - **Not verified:** a run in a real browser.
- **Habit and stock forms** (the first two bullets, completing them) – done on `refactor/habit-stock-forms`.
  - **As built:**
    - **Nested data in a form.** The metric definitions and the stock metric defaults are not flat, so each travels in one hidden field as JSON, which the action reads with `getFormJson` (`src/utils/get-form-json.ts`). Unreadable JSON fails before anything is written. `ActionForm` takes `encType="multipart/form-data"` for forms with a file input.
    - **Habit fields.** `HABIT_FIELD_LIMITS` in `@const` sets the name, description and motivation lengths for the inputs' `maxLength` and counters. `getHabitFieldErrors` checks the same limits on the server and requires a non-blank name whenever one is submitted. Both habit actions use it.
    - **Create dialog.** The dialog body is an `ActionForm` posting `intent=create-habit`, `name`, `description`, `traitId`, the `icon` file input and the `metricDefinitions` JSON to `/habits`. The `/habits` action now requires an intent and rejects unknown ones with a 400. `MetricDefinitionForm`'s name field lost its `name` attribute, which would have clashed with the habit's `name` field and its errors.
    - **Habit details action.** `/habits/:habitId` reads form data for every intent (`HabitDetailsIntent`); `HabitDetailsSubmission` is deleted. The icon upload posts `intent=upload-icon`. The delete, trait change and metric save post form fields too.
      - `update-habit` patches only the fields present in the form, trims them, and stores a blank description, motivation or trait as `null`.
      - The stock intents need a `stockId` (400 otherwise). Toggling depletion is its own `set-stock-depleted` intent, so it no longer goes through the stock field validation.
    - **Inline habit edits.** The name, description and motivation editors are each an `ActionForm` with a submit button. Enter submits the inputs natively and Escape cancels. `onSubmit` closes the editor without posting when the value didn't change or a save is pending.
    - **Stock forms.** `AddStockForm` and the `StockListItem` editor are `ActionForm`s with named fields. The server validates them (blank name, negative cost, currency not 3 letters, missing or non-whole item counts), uppercases the currency, and caps the remaining items at the total, which the editor used to do. The client checks that disabled Save are gone, except for a pending save.
    - **Tests** cover the habit details action on form fields (patching, validation, stock fields, missing stock id, unknown intent), the `/habits` action's new validation, and the forms themselves: the create dialog's posted fields (the multipart body is read as text, because Node can't parse jsdom files back), the stock form's posted fields and field errors, and the inline name edit.
    - **Not verified:** a run in a real browser.
- Build action URLs and links with the type-safe `href()` instead of strings such as `` `/habits/${id}` ``, `/resources/occurrences` and `/calendar/month/${y}/${m}/${d}` – done on `refactor/type-safe-href`.
  - **As built:**
    - Every route path in links, `navigate()` calls, fetcher actions and loads, redirects, and the auth services' callback URLs goes through `href()`, so renaming a route or a param is a type error. Search strings are appended after it, e.g. `` `${href('/login')}?${params}` ``.
    - **Calendar.** Each view is its own route, and `href()` takes only literal patterns, so `getCalendarHref(view, date?)` (`src/utils/calendar-href.ts`) maps a view and an optional date to the view's pattern. All calendar navigation uses it, along with the default signed-in path, the landing page's links and prefetch, and the fallback redirect. `CalendarNavigation` and `CalendarNavigationButtons` now read the view from the path with `isCalendarView`, falling back to the month view.
    - **One redirect changed:** signed-in visitors to `/reset-password` go straight to `/calendar/month`, without the hop through `/calendar`.
    - Path checks such as `pathname.startsWith('/calendar')` for the active sidebar item stay strings, because they match prefixes rather than build URLs.
    - Tests cover `getCalendarHref`. The existing tests run unchanged.

### 3. Optimistic and pending UI

- **Optimistic UI** from `useFetchers()`: show a just-logged occurrence chip in its month cell, flip stock depletion, show edited habit names and note content immediately, and hide deleted rows while the deletion is pending.
  - Done on `feat/optimistic-ui`.
  - **As built:**
    - **Reading pending writes.** `collectPendingCalendarWrites` and `collectPendingHabitWrites` (`src/utils/pending-writes.ts`) read `useFetchers()`, filtered by action path and intent: JSON bodies for `/resources/occurrences`, form fields for `/resources/notes` and `/habits/:habitId`. A write counts as pending while its fetcher submits and while the loaders revalidate, unless the action returned `ok: false`. A failed write rolls back on its own, because the loader data never changed, and its toast says why.
    - **Calendar.** `useCalendarData()` applies the pending calendar writes with `applyPendingCalendarWrites` (`calendar-data.service.ts`), which rebuilds every index through `createCalendarData`, so cells, chips, the drawer list and the period summary agree. `CalendarData` now carries its `range` for this.
      - Logged entries are built from the habit in `useHabits()` and the submitted `occurredAt`, with a `pending-<fetcherKey>` id and `isPending: true`. Edited entries take the new habit, time and photos.
      - Deleted entries, removed metric values and deleted notes disappear. Day, week and month notes and entry notes show their new content.
      - The merged result is cached per loaded data object, so the cells and chips share one merge per render.
      - A chip whose entries are all pending is dimmed and not clickable. A pending entry's edit and delete buttons in the drawer are disabled. The drawer no longer tracks which entry or metric value is being removed, because it disappears.
    - **Drawers close on submit.**
      - The occurrence save runs on a keyed fetcher (`OCCURRENCE_SAVE_FETCHER_KEY`). `useOccurrenceFetcher` calls `onSubmitted` once the photos are uploaded and the save is submitted. `OccurrenceDrawer` stays mounted and shows the result's toasts through `useActionFetcher(undefined, { key })`.
      - `NoteDrawer` closes in the form's `onSubmit` and after a removal. When the action returns field errors, it reopens for the submitted period, and the error shows next to the text area. Its client check now trims the content.
    - **`useActionFetcher`** takes an optional `{ key, onFailure }`. `onFailure` gets the failed result once the fetcher is idle.
    - **Habit details.** The name, description and motivation show the submitted value while the save is pending, and the trait chip shows the chosen trait. Editors close on submit and reopen for the fields with field errors.
    - **Stocks.** `HabitStockManager` applies pending depletion changes and hides stocks being removed. Active and depleted stocks render in one keyed list, so a row keeps its fetcher when it moves between the groups.
    - **Habits table.** It hides habits with a pending `delete-habit`.
    - **Not changed:** the notes page has no edit UI, so it shows no pending notes. Photo removal already updated its own state. The §9 issue of `NoteDrawer` overwriting text typed before the note loads remains.
    - **Tests** cover the collectors, the calendar merge, `useCalendarData` with a pending and then a failed save, close-on-submit for both drawers (with the note drawer reopening on a field error), pending habit fields and editor reopening, pending stock depletion and pending habit deletion.
    - **Not verified:** a run in a real browser.
- **Progress bar.** Replace the root "We're preparing the app" overlay with a slim global bar driven by `useNavigation()` and `useFetchers()`.
  - Done on `feat/global-progress-bar`.
  - **As built:**
    - `GlobalProgressBar` (`src/components/common/GlobalProgressBar.tsx`) is rendered by the root route. It is busy while `useNavigation()` or any `useFetchers()` entry is not idle, and shows only after 150 ms, so cached calendar moves don't flash it. It is a fixed 2px accent bar above the header with an indeterminate slide, which becomes a static bar under reduced motion, and it fades out when idle.
    - The root's full-screen `AppShellSkeleton` overlay while entering the app is gone: the current page stays visible with the bar. `AppShellSkeleton` is now only the app layout's `HydrateFallback`.
    - The app layout no longer adds an `initialized` class to a `#root` element that doesn't exist.
    - **Tests** cover the delay, navigations and fetcher submissions.
    - **Not verified:** a run in a real browser.
- **View transitions** for month, week and day switches. React Router 8.5 deprecates its own `viewTransition` option and `useViewTransitionState` in favour of React's `<ViewTransition>`, which activates inside the `startTransition` the router already wraps its state updates in.
  - Done on `feat/calendar-view-transitions`.
  - **As built:**
    - **Calendar periods.** `CalendarPeriodTransition` (`src/components/calendar/`) wraps the month, week and day grids, not the sidebars. It keeps the last committed period in state and sets the boundary's `update` class from it (`getCalendarPeriodDirection` in `@utils`). Moving to a later period slides the grid in from the end, and an earlier one from the start. This holds whatever started the move: the period buttons, the month and year pickers, "today", arrow keys, the day swipe, week links in the month grid and the browser's back and forward buttons. Revalidations and pending writes keep the same period, so they don't animate the grid.
    - **No transition types.** The plan passed types from each trigger through react-aria's router. Deriving the direction from the period covers every trigger, history navigation included, and needs no navigate wrapper.
    - **View switches.** Each view's boundary is named `calendar-period`, so switching views unmounts one and mounts another with the same name. That forms a `share` pair, which crossfades the grids.
    - **Focused date from the URL.** The views now read their focused date from the route params during render (`getFocusedCalendarDate`), through react-stately's controlled `focusedValue` for the month and week views. The effects that synced it after the commit are gone, so the commit that changes the URL already shows the new period, which the transition needs. Week columns and the day's hour list are keyed by date, so a new period mounts fresh and its chips don't animate on their own.
    - **Chips.** Each chip group is a keyed `<ViewTransition>` with `chip-enter` and `chip-exit`, so a logged entry (shown optimistically) pops in and a deleted one pops out.
    - **Lists.** Stocks, the "Depleted" label and the notes page's notes are keyed boundaries that fade in and out and move to their new position, so a stock glides between the active and depleted groups.
    - **CSS** (`src/index.css`): the root snapshot doesn't animate, so the header and sidebars stay still. Slides move by 2rem with a fade over 220 ms, and reduced motion turns every view transition animation off.
    - `SwipeableContainer` lost its unused `direction` and `swipeKey` props.
    - **Not done:** habit table rows, because `view-transition-name` on a `<tr>` isn't reliable across browsers.
    - **Tests** cover the period direction. jsdom has no `startViewTransition`, so the animations were checked in Chromium: period moves (buttons, arrow keys, back and forward) start `calendar-next`/`calendar-prev`, view switches `calendar-view`, and logging and deleting an entry `chip-enter`/`chip-exit`, with no transition on the revalidation that follows. Safari and Firefox weren't checked.

### 4. Data loading performance

- **Link prefetch.** Add `<Link prefetch="intent">` to the sidebar and calendar navigation. With server loaders it prefetches the `.data` request as well as the modules, and could replace the custom sibling-range prefetch in `calendar-data.service.ts`.
  - Done on `feat/link-prefetch`.
  - **As built:**
    - **Where.** The sidebar's `NavLink`s (Calendar, Habits, Notes) and the habit names in `HabitsTable` use `prefetch="intent"`. Settings sits in the user menu, a HeroUI `Dropdown.Item href` that can't take `prefetch`, so `UserMenu` renders `<PrefetchPageLinks page="/settings" />` while the menu is open.
    - **Calendar links only preload modules.** React Router leaves routes with a `clientLoader` out of the data prefetch, and the `app` and `calendar` layouts both have one; the calendar views have no loader. So prefetch can't replace the sibling-range prefetch in `calendar-data.service.ts`, which stays. The calendar's own navigation buttons are HeroUI links and were left as they are.
    - **Cache headers.** A `no-store` response (§4 cache headers) can't be kept for the navigation that follows it. In Chromium the click fetched `/habits.data?_routes=habits` again in full after the hover had prefetched it, so every hover cost a wasted server request (on Habits, the stats RPC). `private, no-cache` didn't help either. `supabaseMiddleware` now answers requests marked `Sec-Purpose: prefetch` (or `Purpose: prefetch`) with `private, max-age=10` instead. Everything else stays `private, no-store`, and so does a prefetch that refreshed the session.
    - **Trade-off:** after hovering a link, saving something and then clicking that link within 10 seconds, the page shows the data from before the save until its next revalidation.
    - **Verified in Chromium** through a production build against local Supabase: hovering Habits and Notes prefetches their `.data`, and the click reuses it (0 bytes transferred, one server request per page). Safari doesn't support `<link rel="prefetch">`, so it only loads on click.
    - **Found:** every client navigation also fetches `_routes=app`, so the app layout's profile, habits and traits reload on plain path changes too (e.g. `/habits` → `/notes`). That contradicts the revalidation notes in AGENTS.md and predates this change. (Fixed on `fix/app-layout-revalidation`, §9.)
    - **Tests** cover the prefetch cache header (and a session refresh keeping `no-store`) and the user menu prefetching Settings only while open.
- **Streaming.** Return promises from server loaders for slow, non-critical data (habit stats, period summaries, the notes list after the first page) and render them with `<Await>` or `React.use` under `Suspense`.
  - Done on `feat/stream-habit-stats`.
  - **As built:**
    - **Habit stats.** The `/habits` `loader` returns `habitsStats` as a promise, without awaiting it. A failed stats load is caught on the promise (`console.error`, then `{}`), so it never rejects and the page never errors.
    - `HabitsTable` renders its rows at once from `useHabits()`. Only the last-entry, longest-streak and total-entries cells read the stats, each through `HabitStatsCell`: a `<Suspense>` boundary with a HeroUI `Skeleton` fallback around a reader that calls `React.use()`. React Router's revalidations run in a transition, so after a write the cells keep their previous values until the new stats arrive instead of flashing the skeleton.
    - **Period summaries** are computed in the browser from `useCalendarData()` (`CalendarSidebar`, `CalendarPeriodSummary`), so no loader has them to stream.
    - **The notes list** is a single query. Keyset pagination (below) removes the cost of loading more instead of streaming it.
    - The app UI still renders only in the browser (§1), so a document request waits for the data either way. Streaming helps client navigations: the `.data` response sends the page loader's other data first and the stats when the RPC finishes.
    - **Tests** read the loader's promise and render the table with a pending promise, checking that the stats appear once it resolves. A suspended render only retries in jsdom when the initial render ran inside `await act(...)`.
- **Abort signals.** Pass `request.signal` to Supabase (`.abortSignal()`) in loaders that don't share cached requests: habit details, the notes page, settings identities and the period-note lookup.
  - Done on `refactor/loader-abort-signals`.
  - **As built:**
    - `getHabit` and `getPeriodNote` take an optional signal, because actions call them too. `listAllNotes` requires one. The signal is set before `.maybeSingle()`, which returns a builder without `abortSignal`.
    - The habit details and notes `loader`s and the `/resources/notes` `clientLoader` pass `request.signal`. The period-note lookup gains the most: when `NoteDrawer` steps to another period, the new `fetcher.load` aborts the previous request, and the Supabase call with it.
    - An aborted query resolves with an `AbortError`, which the services rethrow. React Router discards the aborted loader's result.
    - **Settings identities are left out.** `auth.getUserIdentities()` takes no signal. Aborting it would need a per-request `global.fetch` wrapper on the server client, which would also abort the shared session and profile lookups.
    - **Tests** expect the request's signal in the service calls and check that aborting it reaches the period-note lookup.
    - **Not verified:** whether Vercel's runtime fires `request.signal` on the server when a client disconnects.
- **Cache headers.** Add `headers` exports with `Cache-Control` on server loaders for rarely changing data, such as traits. Use this sparingly, as the React Router docs advise.
  - Done on `refactor/cache-headers`, by deciding against caching.
  - **Why nothing is cacheable:**
    - Every app response depends on the visitor's session cookie, so a shared cache (Vercel's CDN) must never store one.
    - A `private, max-age` browser cache doesn't fit either. Headers apply to a whole response, and one `.data` request bundles the app layout (profile, habits, traits, flash toasts) with the page's loader. Revalidation after an action requests the same URL, so a cached response would be stale right after a write and would replay or drop flash toasts.
    - Traits change too (`create-trait`) and share the app loader with habits and the profile.
    - The landing page is prerendered and served as a static file, so route `headers` don't apply to it.
  - **As built:** `supabaseMiddleware` marks every app response that has no `Cache-Control` of its own as `private, no-store`. That used to happen only on a token refresh (from `@supabase/ssr`); other responses had no header, which left them to the caches' heuristics. One middleware covers every app route, document and `.data` alike, where `headers` exports would have to be repeated on each route because the deepest one wins. A route that sets its own `Cache-Control` keeps it, and `Set-Cookie` is untouched. The calendar's browser range cache remains the app's cache.
  - **Tests** cover the default header, a route's own header, and the cookies kept alongside.
  - **Verified** through the production server build: `/calendar/month`, `/calendar/month.data`, `/login` and the signed-out `/habits` redirect all send `Cache-Control: private, no-store`.
- **Notes pagination.** Switch the notes page to keyset pagination on `created_at`, so "load more" stops re-fetching earlier pages.
  - Done on `refactor/notes-keyset-pagination`.
  - **As built:**
    - **Query.** `listNotesPage` (replaces `listAllNotes`) orders by `created_at` and then `id`, both descending, and fetches one row more than the page size to tell whether more exist. With a cursor it adds `created_at <= cursor` and `(created_at < cursor OR id < cursor id)`. The first condition lets the index seek straight to the cursor; with only the `OR`, Postgres walked every newer note. It filters by `user_id` too, so the planner can use the index under row level security.
    - **Index.** `idx_notes_user_id_created_at_id` on `(user_id, created_at DESC, id DESC)` replaces `idx_notes_user_id`, which it covers (migration `20261124195900_replace_notes_user_id_index`).
    - **Cursor.** `encodeNotesCursor`/`parseNotesCursor` (`src/utils/notes-cursor.ts`) turn `{ createdAt, id }` into `<created_at>~<id>`, keeping the timestamp's full microsecond precision. An invalid cursor loads the first page.
    - **Loader.** `/notes` returns `{ notes, nextCursor }`: the first page, or with `?before=<cursor>` the page after it.
    - **List.** `NotesList` renders the loader's first page. Scrolling to the bottom raises `requestedPages`, and each further page is a `NotesListPage` that loads `/notes?before=…` on its own keyed fetcher (`notes-page-<cursor>`) and renders the next page after it.
      - Each page's cursor is the previous page's last note _as currently loaded_. A note created or deleted in an earlier page moves that cursor, and the later pages remount and reload, so the list never shows a gap or a duplicate. Edits revalidate every loaded fetcher in place.
      - The last page renders a hidden load-more marker while more notes exist. The scroll handler only requests the page after the marker's depth, so repeated scroll events can't request extra pages.
      - A `fetcher.load` doesn't change the URL, so loading more no longer reloads the app layout or earlier pages. The trade-off is that a reload starts from the first page again; scroll depth isn't worth sharing.
    - **Tests** cover the cursor, the loader (first page, cursor page, invalid cursor, signed-out), and the list loading the page after the cursor once, then stopping at the end.
    - **Verified against local Supabase** with a throwaway user and 45 notes, three per timestamp: three pages of 20, 20 and 5, every note exactly once. `EXPLAIN` shows an index scan on the new index with `created_at <= cursor` as an index condition and no sort.
    - **Not verified:** a run in a real browser.
    - **Tooling.** Supabase CLI 3.2's `db diff` compares the migrations with the live database and ignores `supabase/schemas`. Declarative schemas now go through `supabase db schema declarative sync`, so `yarn db:diff` runs `sync --no-apply`, and AGENTS.md and the README describe the new workflow (no `db:stop` step). The migration was written by hand to match `07_notes.sql`, and `sync` afterwards found no schema changes, so the two match.
- **Atomic writes.** Turn multi-step writes into Postgres RPCs, so each action makes one transactional call: habit plus metric definitions, the occurrence create/update orchestration and stock-default replacement. This fixes partial writes (duplicate habits on retry). Photo paths already change through single-statement functions (server actions step 3).
  - Done on `refactor/atomic-write-rpcs`. Also covers GitHub issues #415 and #416, which listed the same flows from the stocks PR (#414).
  - **As built:**
    - **Four functions**, all `SECURITY INVOKER` with an empty `search_path` (so row level security still applies), executable only by `authenticated` and `service_role`. They set `user_id` from `auth.uid()` and pass the camelCase `config`/`value` JSON through untouched, so the existing CHECK constraint and validation trigger still run. Migration `20261128130417_add_atomic_write_functions`, generated with `yarn db:diff`. The redundant `postgres` grant lines were removed, and the file is wrapped in `-- noqa` like the photo-path migration.
      - `create_habit_with_metrics(p_habit, p_metrics)` (`08_habit_metrics.sql`) inserts the habit, then its metrics through `save_habit_metrics`.
      - `save_habit_metrics(p_habit_id, p_removed_ids, p_added, p_updated)` deletes, inserts and updates a habit's metrics.
      - `save_stock(p_habit_id, p_stock, p_metric_defaults, p_stock_id)` (`12_habit_stock_metric_defaults.sql`) creates or updates a stock, and replaces its metric defaults when they're given.
      - `save_occurrence(p_occurrence, p_note, p_metric_values, p_stock_usages, p_depleted_stock_ids, p_photo_paths, p_occurrence_id)` (`13_occurrence_stock_usages.sql`) creates or updates an entry with all its parts.
        - Usages are matched by stock: deleted when their stock is no longer selected, otherwise upserted, so the usage triggers restore and apply quantities.
        - The note is upserted or deleted by `occurrence_id`, so the client's `noteId` is now only used for optimistic UI.
        - A missing entry raises "This entry no longer exists".
      - The arguments that mean "create" or "keep the defaults" come last with `DEFAULT NULL`, so the generated types make them optional.
    - **Services.** `createHabitWithMetrics`, `saveHabitMetrics`, `saveStock` and `saveOccurrence` each make one `rpc()` call. The multi-step helpers they replace are deleted, along with their insert and update model types and `occurrence-stock-usages.service.ts`: `createHabit`, `createHabitMetrics`, `patchHabitMetric`, `destroyHabitMetrics`, `upsertMetricValues`, `createStock`, the stock-default create and delete helpers, `createOccurrence`, `patchOccurrence`, `addOccurrencePhotoPaths` and the usage helpers. `buildHabitMetricInsert` became `buildHabitMetricDefinition`, which no longer takes the habit and user ids.
    - **Actions.** Validation, the own-folder photo check and the cost calculation (`calculateOccurrenceCost`, from a `getHabit` read) stay in TypeScript, before the single call. If `create_habit_with_metrics` fails after the icon was uploaded, the action deletes the icon too. `addStock`/`updateStock` became one `saveStockForm`, and `addOccurrence`/`updateOccurrence` became one `saveOccurrenceSubmission`.
    - **Issue #416, item 5 (trigger race):** not a bug. The usage triggers change `remaining_items` with a single `UPDATE … SET remaining_items = remaining_items - quantity`, which takes the row lock and re-reads the row under concurrency, so `SELECT … FOR UPDATE` would add nothing. Using more items than remain breaks the `remaining_items >= 0` check; inside `save_occurrence` that now fails the whole save instead of leaving an entry without its usages.
    - `add_occurrence_photo_paths` no longer has a caller, because `save_occurrence` appends new paths. It stays in the database for now, so a server still running the previous build keeps working while this deploys. Drop it in a later migration.
    - **Tests** rewrite the habit, habit details and occurrence action tests to expect one service call each, and add the icon clean-up after a failed habit creation.
    - **Verified against local Supabase** as a signed-in throwaway user calling the functions:
      - Each function wrote everything it should: habit with metrics; metric remove, add and update; stock with defaults; entry with note, metric value, usage, photo and the stock count going from 5 to 3; the update changing the usage to 1 (stock back to 4), dropping the note, appending a photo and marking the stock depleted.
      - Each failure left nothing behind: a rejected metric rolled back the habit; a rejected metric update rolled back the added metric; rejected defaults kept the stock's name and old defaults; a rejected metric value on create left no entry and no stock change; a rejected value on update kept the usages, note and counts.
      - Updating a missing entry and using more items than remain both failed cleanly.
      - `anon` gets "permission denied" for all four.
    - **Not verified:** a run in a real browser.

- **Instant navigation.** A click should open the next page at once and stream its data into it, instead of waiting for the loaders.
  - Done, uncommitted on `main` (2026-11-29).
  - **Why:** a navigation only commits once every loader on the next page has returned, so each click waited for a Vercel function (cold starts took up to 6 s in the production logs) and its Supabase queries.
  - **As built:**
    - **`streamData`/`streamResolvedData`/`useStreamedValue`/`useIsStreamingData`** (`src/utils/streamed-data.ts`). `streamData` marks a promise with the `status`/`value`/`reason` fields React writes on the promises it reads, so `React.use()` returns a settled one without suspending, and counts the pending ones. `GlobalProgressBar` stays visible while any of them is pending, so it still shows that data is on its way after the navigation itself has finished.
    - **Page routes.** Habits, habit details, notes and settings each add a `clientLoader` that calls `serverLoader()` without awaiting it and returns its data as a streamed promise (`habitsStats`, `habit`, `page`, `connectedIdentities`). Their server `loader`s return the same promises un-awaited, so the first document load and client navigations share one shape. Each page reads it with `React.use()` inside a `<Suspense>` boundary: `ContentSkeleton` for a habit, `InfinityLoader` for notes, a `Spinner` for the connected accounts. The habit details boundary is keyed by `habitId`, so moving from one habit to another shows the skeleton instead of holding the previous habit.
    - **Habit not found** is now a `null` habit rendered inline, because a 404 can no longer be thrown from the loader.
    - **Calendar.** The `clientLoader` returns `{ calendarData, occurrenceDetails, rangeKey }` without awaiting them. A range the browser range cache already holds is returned settled (`getCachedCalendarData`, `getCachedOccurrenceDetails`), so it renders with its entries at once. `useCalendarData()` reads `calendarData` with `useStreamedValue`, so the grid renders empty and the entries fill in. It doesn't suspend.
      - **Reloading the range on screen** (after a write) awaits `calendarData` in the `clientLoader`. Otherwise the pending writes would drop out of `useFetchers()` before the new entries arrived, and the entry would vanish and come back.
    - **Reloads of the data on screen wait.** `useShownLoaderKey(routeId, key)` records what a mounted route shows (the calendar's range key, the habit id, settings), and `waitForShownData` makes its `clientLoader` await the data only when it reloads that same data. A navigation to other data, or back to a range after leaving the calendar, still opens at once. Without it, a habit's name reverted to its old value after a save, because the fetcher's `formData` cleared before the saved habit arrived.
    - **The edit form needs a details record.** Every loaded occurrence has one, even when empty, so a missing record means the details are out of step with the entries. Opening the form with empty stock usages would delete the stored ones on save (`save_occurrence` treats the list as complete), so the form shows the reload message instead, and opens once the record arrives.
      - **Keyed boundaries.** A navigation renders in a transition, and React keeps an already visible `<Suspense>` boundary on its old content until a new promise inside it resolves. The period summary's and the occurrence drawer's boundaries are keyed by `useCalendarRangeKey()`, so a new range shows their spinners. Without the key, the whole calendar stayed on the previous month until the metric details arrived.
    - **Trade-offs:**
      - React Router leaves routes with a `clientLoader` out of the `.data` link prefetch, so hovering Habits, Notes, a habit or the user menu now only preloads modules. The prefetch cache header in `supabaseMiddleware` no longer has a page request to serve.
      - A fast load flashes its skeleton briefly.
      - `useCalendarData()` returns empty data while a new range loads, so code that reads it can't tell "loading" from "no entries".
  - **Tests** cover the helpers, each page's streamed loader data, the habit details `clientLoader`, the calendar opening a new range without waiting and waiting on a reload of the range on screen, and `useCalendarData()` staying empty until a streamed range arrives.
  - **Verified in the browser** against the dev server, with every Supabase and `.data` request delayed by 2 s: the next month, Habits, Notes, Settings and a habit's page each opened within about 0.3–0.4 s with their skeletons and the progress bar, and their data filled in afterwards. Writes weren't exercised, because that dev server uses the production database.

### 5. Move the remaining UI state to the URL and cookies

- **Drawers → search params.** `?log=YYYY-MM-DD`, `?entry=<id>` and `?note=day:YYYY-MM-DD`: the back button closes a drawer, links can be shared, and the drawer survives a reload. This removes `occurrenceDrawer`/`noteDrawer` from Zustand.
- **Calendar filters → search params or a cookie.** For example `?hide=<habitIds>`, giving shareable filtered views. A cookie (§ next bullet) would persist them per device instead.
- **Theme and sidebar mode → a cookie.** Read it in the root `loader` (the docs' "Persistent UI State" cookie pattern), so the server renders the right theme. This deletes the inline theme script, `theme.store.ts` and the `localStorage` sidebar mode.
- **What would still be Zustand:** the promise-based confirmation dialog and the mobile sidebar flag. Both could become small React contexts, which would let you remove `zustand`, `immer` and `@redux-devtools/extension` entirely.

### 6. Routing structure and metadata

- Use `meta` exports instead of inline `<title>` elements, with titles built from `loaderData` (for example the habit name) and one title template.
- Group the app routes under pathless layouts: `authenticated` (with the server middleware from §1) and `public` (login, register, reset, anonymous login).
- Move route modules from `src/pages/` to `src/routes/`, optionally using file-based `flatRoutes()`, so `src/components/` stays presentational. The pages barrel would then export nothing.

### 7. Observability

- Add a server `handleError` in `entry.server.tsx` that reports server loader and action errors to Rollbar. This needs a token with the `post_server_item` scope; the server build currently only has a client token.
- Verify the `SOURCEMAP_BROKEN` warnings against real Rollbar stack traces. If traces are broken, disable route module splitting or fix the plugin's sourcemaps.
- Consider React Router's instrumentation API (`how-to/instrumentation` in the docs) for loader and action timings.

### 8. Testing

- Add end-to-end tests (for example Playwright against `yarn dev` with local Supabase) for the manual checks listed under Verification: auth flows, calendar navigation, occurrence and note CRUD, habit, metric and stock management, and settings.
- Add route integration tests with `createRoutesStub` that cover loader → component → fetcher → action → revalidation for the calendar and the drawers.

### 9. Known issues found during the migration

- ~~`updateUser` builds its email redirect with `userId=${attributes}`, so the URL contains `[object Object]`.~~ Fixed with the auth callback route.
- ~~Nothing consumes the `returnTo` that the OAuth consent page sends signed-out users to (§1).~~ Fixed with the server auth guard: consent requests go through `/login?returnTo=…`.
- `NoteDrawer` overwrites text typed before the period note finishes loading.
- ~~A habit whose metric creation fails after the habit row was written can be duplicated by retrying (§4, atomic writes).~~ Fixed by `create_habit_with_metrics`.
- `/habits/:habitId` with a non-UUID id shows "Couldn't load this habit" instead of "Habit not found".
- The occurrence drawer's day navigation shows no entries outside the loaded calendar range. Fix it with a `fetcher.load` fallback to a day-range loader, or with the URL-driven drawers from §5.
- `getLongestHabitStreak` and its RPC are unused (existing TODO in `occurrences.service.ts`).
- ~~Every client navigation reloaded the app layout's data (`_routes=app`), because single fetch revalidates every loader on navigations in framework mode.~~ Fixed on `fix/app-layout-revalidation`:
  - The app layout exports `shouldRevalidate = shouldRevalidateAppData` (`src/utils/app-revalidation.ts`). It reloads after a successful submission until a load completes, and on `revalidate()` and same-URL navigations. Any other navigation keeps the loaded data. Search-param changes no longer reload it either, because the app data doesn't depend on the URL.
  - The write tracking is a version counter, like the `markAppDataStale` machinery from #488. Every successful submission seen by `shouldRevalidate` raises it, and the `clientLoader` records it through `trackAppDataLoad(request.signal)` once a load completes without being aborted. So a navigation that interrupts the revalidation still reloads, and a load that started before the write doesn't count.
  - **Tests** cover plain navigations, same-URL reloads, writes, aborted loads, loads that started before a write, failed writes and GET submissions.
  - **Verified in Chromium** through a production build against local Supabase with a throwaway user:
    - `/habits`, `/notes` and `/settings` navigations fetch only their own route, and calendar moves fetch nothing.
    - A trait creation revalidates `_routes=app`. The next navigation skips it again.
    - A navigation started right after a write still fetches `_routes=app`, and both new traits appear.
  - **Also found:** a browser holding the session cookie of a deleted user stayed on the app-shell skeleton on every page, until the cookie was removed.
- ~~Calendar pages timed out (Vercel `FUNCTION_INVOCATION_TIMEOUT` after 10 s, Supabase `canceling statement due to statement timeout`).~~ Fixed:
  - **Cause.** The occurrence query itself took about 60 ms (249 rows for a month, all embeds by index). The database instance was starved: trivial statements such as the pooler's `pgbouncer.get_auth` and PostgREST's `set_config` took up to 7 s, and sign-ins timed out too. Every calendar load added six queries (the range plus both sibling prefetches, each twice the range's length), and table statistics were weeks old.
  - **Changes.** The sibling-range prefetch is gone. The calendar select keeps the occurrence row with the habit's name, icon and trait, and drops metric definitions (read from the habits), metric values and stock usages. Those load in the browser after the calendar (`listOccurrenceDetails`, `useOccurrenceDetails`, see [METRICS.md](METRICS.md#data-loading-and-mutations)). The root route sets Vercel's `maxDuration` to 30 s. `ANALYZE` was run on the public tables.
  - **Still open.** Move the Supabase project off the smallest compute tier, which is the actual bottleneck.
- ~~After a successful login the user lands on `/calendar`, which redirects once more through the calendar layout loader to `/calendar/month`.~~ Fixed with server loaders: sign-ins and the landing page's links go straight to `/calendar/month`.
