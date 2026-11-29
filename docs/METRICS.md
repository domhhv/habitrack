# Metrics

Habit metrics let users attach configurable measurement definitions to habits. When logging an occurrence, users enter values for each metric. This document covers both **habit metric definitions** (the schema) and **occurrence metric values** (the data).

## Database

### `habit_metrics` table

Schema: [`supabase/schemas/08_habit_metrics.sql`](../supabase/schemas/08_habit_metrics.sql)

| Column        | Type               | Notes                                                                                                                           |
| ------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | UUID               | PK                                                                                                                              |
| `user_id`     | UUID               | FK `auth.users`                                                                                                                 |
| `habit_id`    | UUID               | FK `habits` (CASCADE DELETE)                                                                                                    |
| `name`        | TEXT               | Non-empty check                                                                                                                 |
| `type`        | `metric_type` enum | See [Metric Types](#metric-types)                                                                                               |
| `config`      | JSONB              | Type-specific configuration, default `{}`. Shape validated against `type` by a CHECK constraint (see [Validation](#validation)) |
| `sort_order`  | INTEGER            | Display ordering within a habit, default `0`                                                                                    |
| `is_required` | BOOLEAN            | Default `false`                                                                                                                 |
| `created_at`  | TIMESTAMPTZ        |                                                                                                                                 |
| `updated_at`  | TIMESTAMPTZ        | Auto-set via trigger                                                                                                            |

Indexes: `idx_habit_metrics_user_id`, `idx_habit_metrics_habit_id`

### `occurrence_metric_values` table

Schema: [`supabase/schemas/09_occurrence_metric_values.sql`](../supabase/schemas/09_occurrence_metric_values.sql)

| Column            | Type        | Notes                                                                                                                              |
| ----------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | UUID        | PK                                                                                                                                 |
| `user_id`         | UUID        | FK `auth.users`                                                                                                                    |
| `occurrence_id`   | UUID        | FK `occurrences` (CASCADE DELETE)                                                                                                  |
| `habit_metric_id` | UUID        | FK `habit_metrics` (CASCADE DELETE)                                                                                                |
| `value`           | JSONB       | Type-specific value shape. Validated against the metric's `type` by a BEFORE INSERT/UPDATE trigger (see [Validation](#validation)) |
| `created_at`      | TIMESTAMPTZ |                                                                                                                                    |
| `updated_at`      | TIMESTAMPTZ | Auto-set via trigger                                                                                                               |

**Unique constraint**: `(occurrence_id, habit_metric_id)` - one value per metric per occurrence. This enables the upsert strategy used by the service layer.

Indexes: `idx_occurrence_metric_values_user_id`, `idx_occurrence_metric_values_occurrence_id`, `idx_occurrence_metric_values_habit_metric_id`

### Relationships

- Deleting a **habit** cascades to its `habit_metrics`, which cascades to `occurrence_metric_values`.
- Deleting an **occurrence** cascades to its `occurrence_metric_values`.
- Deleting a **metric definition** cascades to all its recorded values.

## Metric Types

The `metric_type` enum defines 8 types. Each has its own **config** shape (stored in `habit_metrics.config`) and **value** shape (stored in `occurrence_metric_values.value`).

All types defined in [`src/models/metric.model.ts`](../src/models/metric.model.ts):

| Type         | Config Type              | Value Type                                            | Config Fields                                                                                | Value Fields                                  |
| ------------ | ------------------------ | ----------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `number`     | `NumberMetricConfig`     | `NumericMetricValue`                                  | `unit?`, `min?`, `max?`, `decimalPlaces?`, `preset?`                                         | `{ numericValue: number }`                    |
| `duration`   | `DurationMetricConfig`   | `DurationMetricValue`                                 | `format?`: `'hh:mm'` \| `'hh:mm:ss'` \| `'mm:ss'` \| `'hours'` \| `'minutes'` \| `'seconds'` | `{ durationMs: number }`                      |
| `percentage` | `PercentageMetricConfig` | `NumericMetricValue`                                  | (empty)                                                                                      | `{ numericValue: number }`                    |
| `scale`      | `ScaleMetricConfig`      | `NumericMetricValue`                                  | `min`, `max`, `step`, `labels?`                                                              | `{ numericValue: number }`                    |
| `range`      | `RangeMetricConfig`      | `RangeMetricValue`                                    | `unit?`, `min?`, `max?`, `continueFromLast?`                                                 | `{ rangeFrom: number, rangeTo: number }`      |
| `choice`     | `ChoiceMetricConfig`     | `SingleChoiceMetricValue` or `MultiChoiceMetricValue` | `options: string[]`, `allowMultiple?`                                                        | `{ selectedOption }` or `{ selectedOptions }` |
| `boolean`    | `BooleanMetricConfig`    | `BooleanMetricValue`                                  | `trueLabel?`, `falseLabel?`                                                                  | `{ booleanValue: boolean }`                   |
| `text`       | `TextMetricConfig`       | `TextMetricValue`                                     | `maxLength?`, `multiline?`, `placeholder?`                                                   | `{ textValue: string }`                       |

### Metric Presets

Defined as `METRIC_PRESETS` in [`src/constants.ts`](../src/constants.ts). Presets provide quick setup for common measurements, grouped by category (Duration, Distance, Weight, Volume, Energy, Temperature, etc.). Each preset is `{ name, type, config }` and auto-fills the metric definition form.

## Types & Models

File: [`src/models/metric.model.ts`](../src/models/metric.model.ts)

| Type                     | Purpose                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MetricType`             | Union of the 8 metric type strings                                                                                                                                                                |
| `MetricConfigByType`     | Map from each `MetricType` to its config type (e.g. `number → NumberMetricConfig`)                                                                                                                |
| `MetricValueByType`      | Map from each `MetricType` to its value type (e.g. `range → RangeMetricValue`)                                                                                                                    |
| `MetricConfig`           | Union of all config types (`MetricConfigByType[MetricType]`)                                                                                                                                      |
| `MetricValue`            | Union of all value types (`MetricValueByType[MetricType]`) — **structural**, narrowed by shape, not `type`                                                                                        |
| `HabitMetric`            | Discriminated union keyed on `type`: narrowing `metric.type` narrows `metric.config`                                                                                                              |
| `HabitMetricDefinition`  | The writable fields of a metric (no `habitId`/`userId`), discriminated on `type`/`config`; what the habit metric functions receive                                                                |
| `OccurrenceMetricValue`  | CamelCased row from `occurrence_metric_values`, with `value` typed as `MetricValue` (not `Json`)                                                                                                  |
| `FormMetricDefinitions`  | Client-side form state — **not** discriminated; `config` is the plain `MetricConfig` union because `type`/`config` change independently while editing (see [Form State Flags](#form-state-flags)) |
| `MetricPreset`           | Discriminated `{ name, type, config }` for preset selection                                                                                                                                       |
| `DistributiveOmit<T, K>` | `Omit` that distributes over a union, preserving discriminants (used by `Habit.metricDefinitions`)                                                                                                |

### Why `HabitMetric` is discriminated but `MetricValue` is not

`config` is always stored on the **same row** as `type` (`habit_metrics`), so `HabitMetric` is a `type`-keyed discriminated union — `switch (metric.type)` narrows `metric.config` with no cast.

`value` lives on **different tables** (`occurrence_metric_values`, `habit_stock_metric_defaults`) where the metric `type` is not co-located, so `MetricValue` cannot be discriminated by `type`. It stays a structural union, narrowed via `in` checks, the `matchMetricValue` helper, or the `is*Value` guards (see [Type-safe access](#type-safe-access)).

### Type-safe access

File: [`src/utils/metric-value.ts`](../src/utils/metric-value.ts)

This module is the single place metric `config`/`value` shapes are narrowed. Because the discriminated types require correlated `type`/`config` (and the DB stores `config`/`value` as `Json`), all narrowing goes through these helpers — there are **no `as` casts** for metric config/value/defaults anywhere in `src/`.

| Helper                                                | Use                                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `matchMetricValue(type, value, handlers)`             | Exhaustive dispatch: maps a `(type, value)` pair to its narrowed value type via a per-type handler map. Used by read sites like `formatMetricValue`.                                              |
| `isMetricValue(value)`                                | Structural guard: narrows `Json` → `MetricValue` (no `type` needed). Used where the metric type is not co-located (stock defaults).                                                               |
| `isMetricValueForType(type, value)`                   | Generic guard: narrows a value to `MetricValueByType[type]`. Used by the `MetricValueInput` dispatcher.                                                                                           |
| `isMetricConfigForType(type, config)`                 | Generic guard: narrows a config to `MetricConfigByType[type]`. Used by the config/value field dispatchers.                                                                                        |
| `isHabitMetric(metric)` / `parseHabitMetric`          | Whole-row guard / parser: validates a metric row's `config` against its `type`, narrowing the whole object so the discriminant is preserved. `parseHabitMetric` throws on malformed data.         |
| `parseMetricValueHolder(holder)`                      | Narrows the `value` field of any row (occurrence values, stock defaults) to `MetricValue`; throws on malformed data.                                                                              |
| `buildHabitMetricDefinition(form)`                    | Builds a discriminated `HabitMetricDefinition` from `FormMetricDefinitions` (spreads the validated metric so `type`/`config` stay correlated; re-listing the fields would decorrelate the union). |
| `isNumericValue` / `isDurationValue` / `isRangeValue` | Small structural guards for the common single-shape reads (totals, range continue-from-last).                                                                                                     |

The `parse*` helpers run at the **service boundary** (where camelcased DB rows enter the app) and throw on shape mismatch — defense-in-depth alongside the DB validation below.

### Integration with Habit and Occurrence models

In [`src/models/habit.model.ts`](../src/models/habit.model.ts):

```typescript
type Habit = BaseHabit & {
  // DistributiveOmit (not plain Omit) so each member keeps its `type`/`config`
  // discriminant — a plain Omit would collapse the union and break narrowing.
  metricDefinitions: DistributiveOmit<HabitMetric, 'habitId' | 'userId'>[];
  // ...
};
```

In [`src/models/occurrence.model.ts`](../src/models/occurrence.model.ts):

```typescript
type OccurrenceDetails = {
  // OccurrenceMetricValue.value is MetricValue (not Json).
  metricValues: Omit<OccurrenceMetricValue, 'userId' | 'occurrenceId'>[];
  // ...
};
```

Metric definitions are loaded with each habit. An occurrence's metric values are not part of `Occurrence`: they are `OccurrenceDetails`, loaded separately for the calendar range (see [Data Loading and Mutations](#data-loading-and-mutations)).

## Service Layer

File: [`src/services/metrics.service.ts`](../src/services/metrics.service.ts)

| Function                 | Signature                                                                | Notes                                                                                    |
| ------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `saveHabitMetrics`       | `(habitId, { added, removedIds, updated }) => Promise<void>`             | One `save_habit_metrics` call: deletes, inserts and updates in one transaction           |
| `createHabitWithMetrics` | `(habit, metricDefinitions: HabitMetricDefinition[]) => Promise<string>` | In `habits.service.ts`. One `create_habit_with_metrics` call; returns the new habit's id |
| `destroyMetricValue`     | `(occurrenceId, habitMetricId) => Promise<void>`                         | Delete specific value                                                                    |

Occurrence metric values are written by `saveOccurrence` (`occurrences.service.ts`, the `save_occurrence` function), which upserts them on the `(occurrence_id, habit_metric_id)` conflict together with the rest of the entry.

### Database functions

Defined in [`08_habit_metrics.sql`](../supabase/schemas/08_habit_metrics.sql) and [`13_occurrence_stock_usages.sql`](../supabase/schemas/13_occurrence_stock_usages.sql). They are `SECURITY INVOKER` with an empty `search_path`, so row level security still applies, and only `authenticated` and `service_role` may run them. They set `user_id` from `auth.uid()` and pass `config`/`value` JSON through unchanged, so the CHECK constraint and the validation trigger below still apply.

| Function                                                            | Does                                                                                                     |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `create_habit_with_metrics(p_habit, p_metrics)`                     | Inserts the habit, then its metrics through `save_habit_metrics`. A rejected metric rolls the habit back |
| `save_habit_metrics(p_habit_id, p_removed_ids, p_added, p_updated)` | Deletes, inserts and updates the habit's metrics                                                         |
| `save_occurrence(…)`                                                | Writes an occurrence with its metric values, note, stock usages and photos (see [STOCKS.md](STOCKS.md))  |

### Eager loading in related services

- [`src/services/habits.service.ts`](../src/services/habits.service.ts): `HABIT_SELECT` includes `metric_definitions:habit_metrics(id, name, type, config, sort_order, is_required, ...)`
- [`src/services/occurrences.service.ts`](../src/services/occurrences.service.ts): `listOccurrenceDetails` selects `metric_values:occurrence_metric_values(id, value, habit_metric_id, ...)` for a range, keyed by occurrence id, and `getLatestHabitOccurrence` selects the latest entry's values to prefill a new one. The calendar's `listOccurrences` selects no metrics.

Services validate the JSON `config`/`value` of camelcased rows at the read boundary via the `parse*` helpers from [`metric-value.ts`](../src/utils/metric-value.ts) (see [Type-safe access](#type-safe-access)), which throw on a shape that doesn't match the metric `type`.

## Validation

JSON `config`/`value` shapes are enforced at two layers — the database (authoritative) and the app's read boundary (defense-in-depth). **JSON keys are stored camelCased** (the client write path decamelizes shallowly), so the DB checks use camelCase keys (`numericValue`, `durationMs`, `rangeFrom`, etc.).

### Database

- **`habit_metrics.config`** — a same-row CHECK constraint (`habit_metrics_config_shape_check` in [`08_habit_metrics.sql`](../supabase/schemas/08_habit_metrics.sql)) validates the config shape against `type`: `scale` requires numeric `min`/`max`/`step`; `choice` requires an `options` array; `percentage` must be `{}`; the all-optional types only require an object.
- **`occurrence_metric_values.value`** and **`habit_stock_metric_defaults.value`** — a `BEFORE INSERT OR UPDATE` trigger runs `validate_metric_value()` ([`02_functions.sql`](../supabase/schemas/02_functions.sql)), which looks up the metric `type` (these tables don't store it) and raises an exception if the value's JSON shape doesn't match. Triggers are attached in [`09_occurrence_metric_values.sql`](../supabase/schemas/09_occurrence_metric_values.sql) and [`12_habit_stock_metric_defaults.sql`](../supabase/schemas/12_habit_stock_metric_defaults.sql).

These guarantee the runtime invariant the TypeScript discriminated types assume, so the app never needs a defensive cast. Added in migration `..._add_metric_shape_validation.sql`.

### Generated `Json` type

Supabase generates a self-referential `Json` type whose deep recursion makes `camelcase-keys`' type inference exceed TypeScript's instantiation depth limit (`TS2589`). [`scripts/patch-json-type.mjs`](../scripts/patch-json-type.mjs) rewrites it to a non-recursive form after every `yarn db:gen-types` (the script is chained into that command). Metric `config`/`value` are narrowed from this `Json` to their concrete types by the helpers above.

## Data Loading and Mutations

Metric definitions and values are server data, so React Router routes load and change them. No client store is involved.

**Reads**

- Habit metric definitions come with each habit: `habits[habitId].metricDefinitions` from the app layout `clientLoader` (read with `useHabits()`), and the habit details `clientLoader`.
- Occurrence metric values are loaded in the browser after the calendar's occurrences: the calendar layout `clientLoader` returns `occurrenceDetails`, an un-awaited promise from `loadCalendarOccurrenceDetails` (a range cache, cleared with the occurrences cache) that resolves to `null` on failure. The server `loader` never loads them.
- `useOccurrenceDetails()` reads them with `React.use()`, so its callers render inside a `<Suspense>` boundary with a spinner: the period summary list (`CalendarPeriodSummaryList`), and the day list and edit form in `OccurrenceDrawer`. It leaves out the values whose `remove-metric-value` is still in flight (`applyPendingDetailWrites`). Definitions come from `habits[occurrence.habitId].metricDefinitions`.
- When the details fail to load, the summary shows a short message, and the edit form is replaced by one, so a save can't drop values it never received.

**Mutations**

| Intent                | Route action             | What it does                                                                                     |
| --------------------- | ------------------------ | ------------------------------------------------------------------------------------------------ |
| `create-habit`        | `/habits`                | `createHabitWithMetrics()` with the submitted `metricDefinitions` JSON field, in one transaction |
| `save-metrics`        | `/habits/:habitId`       | `saveHabitMetrics()` with the removed, added and updated metrics from the form flags             |
| `create` / `update`   | `/resources/occurrences` | `saveOccurrence()` upserts the submitted `metricValues` with the rest of the entry               |
| `remove-metric-value` | `/resources/occurrences` | `destroyMetricValue(occurrenceId, habitMetricId)`                                                |

After each action, React Router revalidates the active loaders. Habit actions and occurrence actions also call `clearCalendarData()` in `finally`, so the calendar refetches occurrences that embed the changed definitions or values.

## UI Components

All in [`src/components/metric/`](../src/components/metric/):

### MetricDefinitionForm

File: [`MetricDefinitionForm.tsx`](../src/components/metric/MetricDefinitionForm.tsx)

Used inside `AddHabitDialogButton` (new habits) and `HabitDetails` (existing habits) to create, edit, and remove metric definitions.

- Preset selection via Autocomplete (from `METRIC_PRESETS`)
- Metric name, type, and type-specific config fields
- Required toggle
- Visual state indicators (New, To be updated, To be removed)
- Edit/Delete buttons

### MetricConfigFields

File: [`MetricConfigFields.tsx`](../src/components/metric/MetricConfigFields.tsx)

Renders type-specific configuration UI for each metric type (e.g., unit/min/max for number, format buttons for duration, option inputs for choice).

### MetricValueInput

File: [`MetricValueInput.tsx`](../src/components/metric/MetricValueInput.tsx)

Renders the appropriate input control for entering a metric value when logging an occurrence. Each type gets a specialized input (NumberInput, Slider, time fields, chip buttons, Switch, etc.).

Accepts a `previousValue` prop to support the "continue from last" feature for range metrics.

### MetricValuesSection

File: [`MetricValuesSection.tsx`](../src/components/metric/MetricValuesSection.tsx)

Container that renders all `MetricValueInput` components for a given occurrence. Props: `metricDefinitions`, `values`, `previousValues?`, `onChange`.

## Form State Flags

The `FormMetricDefinitions` type adds client-side state flags to metric definitions for managing pending changes in `HabitDetails`:

| Flag            | Meaning                                                 |
| --------------- | ------------------------------------------------------- |
| `isBeingEdited` | Currently in edit mode                                  |
| `isPersisted`   | Already exists in database                              |
| `isToBeAdded`   | New metric, will be created on submit                   |
| `isToBeUpdated` | Existing metric with changes, will be patched on submit |
| `isToBeRemoved` | Marked for deletion on submit                           |

On submit, the dialog processes these flags in order: remove marked metrics, create new metrics, update changed metrics.

## Data Flows

### Defining metrics (Habit Details)

```
HabitDetails loads habit.metricDefinitions
  → converts to FormMetricDefinitions[] with state flags
  → user adds/edits/removes via MetricDefinitionForm
  → on save: useActionFetcher posts intent=save-metrics and metricDefinitions (JSON) to /habits/:habitId
  → server action:
    saveHabitMetrics(habitId, { removedIds, added, updated })
    → save_habit_metrics deletes, inserts and updates in one transaction
  → clientAction wrapper: clearCalendarData() (finally)
  → loaders revalidate, the editor closes on { ok: true }
```

### Logging occurrence with metric values

```
User selects habit in OccurrenceFormView
  → load habit.metricDefinitions
  → fetch previous occurrence's values (for continue-from-last)
  → if stocks selected: auto-populate number metrics from stock defaults (see STOCKS.md)
  → render MetricValuesSection with MetricValueInput per metric
  → user enters values → metricValues: Record<metricId, MetricValue | undefined>
  → on submit:
    → useOccurrenceFetcher submits toOccurrenceValuesSubmission(values) as JSON to /resources/occurrences
    → the server action saves the entry with saveOccurrence(), which upserts the values in the same transaction
```

### Updating occurrence metric values

Same flow but existing values are pre-loaded into form state. The upsert strategy via the unique constraint handles create-or-update seamlessly.

## Metric Totals Aggregation

File: [`src/utils/build-metric-totals.ts`](../src/utils/build-metric-totals.ts)

Calculates summed totals for `number` and `duration` metrics across occurrences in a period, from the summary, the occurrence details and the habits' metric definitions. Used by `CalendarPeriodSummaryList` to display aggregated stats.

- Only sums `number` (via `numericValue`) and `duration` (via `durationMs`) types
- Formats output with units and duration format strings
- Returns `Record<habitId, Array<{ name, formattedTotal }>>`

## Key Design Decisions

1. **JSONB for config and values**: Allows each metric type to have its own shape without separate tables per type. Integrity is enforced at the database level (CHECK + `validate_metric_value` trigger, see [Validation](#validation)) and surfaced in TypeScript via the discriminated `HabitMetric`/`MetricConfig` types. Because `value`'s metric `type` is not co-located in its table, `MetricValue` is a structural union narrowed through the [`metric-value.ts`](../src/utils/metric-value.ts) helpers rather than a `type` discriminant. The net result is **no `as` casts** for metric config/value/defaults anywhere in `src/` — narrowing happens through exhaustive dispatch (`matchMetricValue`) and runtime guards/parsers that throw on malformed data.

2. **Upsert on unique constraint**: The `(occurrence_id, habit_metric_id)` unique constraint enables safe create-or-update semantics without manual delete/insert logic.

3. **Form state flags pattern**: Client-side tracking of pending changes (add/update/remove) prevents premature partial database updates. All changes are committed on dialog submit in one `save_habit_metrics` call, so they apply together or not at all.

4. **Eager loading**: Metric definitions are loaded as part of habits, metric values as part of occurrences, avoiding N+1 queries.

5. **Sort order**: Explicit `sort_order` column allows user-controlled display ordering independent of creation time.
