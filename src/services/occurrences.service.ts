import { getLocalTimeZone, type ZonedDateTime } from '@internationalized/date';
import camelcaseKeys from 'camelcase-keys';
import decamelizeKeys from 'decamelize-keys';

import type {
  Habit,
  Streak,
  MetricValue,
  RawOccurrence,
  OccurrenceDetails,
  TypedSupabaseClient,
  OccurrenceDetailsById,
} from '@models';
import { StorageBuckets } from '@models';
import { parseMetricValueHolder } from '@utils';

import { deleteFile } from './storage.service';

const OCCURRENCE_SELECT = `
  *,
  habit:habits(name, icon_path, trait:traits(id, name, color))
`;

const OCCURRENCE_DETAILS_SELECT = `
  id,
  metric_values:occurrence_metric_values(id, value, created_at, updated_at, habit_metric_id),
  stock_usages:occurrence_stock_usages(id, habit_stock_id, quantity, created_at, updated_at)
`;

type RawOccurrenceDetailsRow = Pick<RawOccurrence, 'id'> &
  Omit<OccurrenceDetails, 'metricValues'> & {
    metricValues: (Omit<OccurrenceDetails['metricValues'][number], 'value'> & {
      value: unknown;
    })[];
  };

export const listOccurrences = async (
  supabase: TypedSupabaseClient,
  [rangeStart, rangeEnd]: [ZonedDateTime, ZonedDateTime]
): Promise<RawOccurrence[]> => {
  const { data, error } = await supabase
    .from('occurrences')
    .select(OCCURRENCE_SELECT)
    .order('occurred_at')
    .gt('occurred_at', rangeStart.toAbsoluteString())
    .lt('occurred_at', rangeEnd.toAbsoluteString());

  if (error) {
    throw new Error(error.message);
  }

  return camelcaseKeys(data, { deep: true });
};

/**
 * The metric values and stock usages of the occurrences in a range, keyed by occurrence id. Each
 * metric value is validated and narrowed by `parseMetricValueHolder`, which throws on malformed
 * data (defended at write-time by the `validate_metric_value` trigger).
 */
export const listOccurrenceDetails = async (
  supabase: TypedSupabaseClient,
  [rangeStart, rangeEnd]: [ZonedDateTime, ZonedDateTime]
): Promise<OccurrenceDetailsById> => {
  const { data, error } = await supabase
    .from('occurrences')
    .select(OCCURRENCE_DETAILS_SELECT)
    .gt('occurred_at', rangeStart.toAbsoluteString())
    .lt('occurred_at', rangeEnd.toAbsoluteString());

  if (error) {
    throw new Error(error.message);
  }

  const rows: RawOccurrenceDetailsRow[] = camelcaseKeys(data, { deep: true });

  return Object.fromEntries(
    rows.map(({ id, metricValues, stockUsages }) => {
      return [
        id,
        { metricValues: metricValues.map(parseMetricValueHolder), stockUsages },
      ];
    })
  );
};

export const getOccurrence = async (
  supabase: TypedSupabaseClient,
  id: RawOccurrence['id']
): Promise<Pick<RawOccurrence, 'id' | 'photoPaths'> | null> => {
  const { data, error } = await supabase
    .from('occurrences')
    .select('id, photo_paths')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data && camelcaseKeys(data);
};

export const removeOccurrencePhotoPath = async (
  supabase: TypedSupabaseClient,
  id: RawOccurrence['id'],
  photoPath: string
) => {
  const { error } = await supabase.rpc('remove_occurrence_photo_path', {
    p_occurrence_id: id,
    p_photo_path: photoPath,
  });

  if (error) {
    throw new Error(error.message);
  }
};

export const destroyOccurrence = async (
  supabase: TypedSupabaseClient,
  { id, photoPaths }: Pick<RawOccurrence, 'id' | 'photoPaths'>
) => {
  const { error } = await supabase.from('occurrences').delete().eq('id', id);

  if (error) {
    throw new Error(error.message);
  }

  if (photoPaths) {
    await Promise.allSettled(
      photoPaths.map((photoPath) => {
        return deleteFile(
          supabase,
          StorageBuckets.OCCURRENCE_PHOTOS,
          photoPath
        );
      })
    );
  }
};

/**
 * When the habit's latest past entry happened and its metric values, which prefill a new entry.
 */
export const getLatestHabitOccurrence = async (
  supabase: TypedSupabaseClient,
  habitId: Habit['id']
) => {
  const { data, error } = await supabase
    .from('occurrences')
    .select(
      'occurred_at, metric_values:occurrence_metric_values(habit_metric_id, value)'
    )
    .eq('habit_id', habitId)
    .lt('occurred_at', new Date().toISOString())
    .limit(1)
    .order('occurred_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.length) {
    return null;
  }

  const { metricValues, occurredAt } = camelcaseKeys(data[0], { deep: true });

  return {
    metricValues: metricValues.map(parseMetricValueHolder),
    occurredAt,
  };
};

// TODO: Remove unused Supabase RPC and this function
export const getLongestHabitStreak = async (
  supabase: TypedSupabaseClient,
  habitId: Habit['id']
): Promise<Streak> => {
  const { data, error } = await supabase.rpc('get_longest_streak', {
    p_habit_id: habitId,
    p_time_zone: getLocalTimeZone(),
  });

  if (error) {
    throw new Error(error.message);
  }

  return camelcaseKeys(data, { deep: true });
};

export const getHabitsStats = async (
  supabase: TypedSupabaseClient,
  habitIds: Habit['id'][],
  timeZone: string
) => {
  const { data, error } = await supabase.rpc('get_habits_stats', {
    p_habit_ids: habitIds,
    p_time_zone: timeZone, // TODO: replace with preferred timezone from to be created user settings table
  });

  if (error) {
    throw new Error(error.message);
  }

  return camelcaseKeys(data);
};

export type OccurrenceFields = {
  cost: number | null;
  currency: string | null;
  habitId: string;
  hasSpecificTime: boolean;
  occurredAt: string;
  timeZone?: string;
};

export type SaveOccurrenceParams = {
  depletedStockIds: string[];
  metricValues: Record<string, MetricValue>;
  note: string;
  occurrence: OccurrenceFields;
  occurrenceId?: string;
  photoPaths: string[];
  stockUsages: { habitStockId: string; quantity: number | null }[];
};

/**
 * Creates the occurrence, or updates it when `occurrenceId` is given, together with its note,
 * metric values, stock usages, depleted stocks and new photo paths in one transaction.
 */
export const saveOccurrence = async (
  supabase: TypedSupabaseClient,
  {
    depletedStockIds,
    metricValues,
    note,
    occurrence,
    occurrenceId,
    photoPaths,
    stockUsages,
  }: SaveOccurrenceParams
) => {
  const { data, error } = await supabase.rpc('save_occurrence', {
    p_depleted_stock_ids: depletedStockIds,
    p_metric_values: metricValues,
    p_note: note,
    p_occurrence: decamelizeKeys(occurrence),
    p_occurrence_id: occurrenceId,
    p_photo_paths: photoPaths,
    p_stock_usages: stockUsages.map((usage) => {
      return decamelizeKeys(usage);
    }),
  });

  if (error) {
    throw new Error(error.message);
  }

  return data;
};
