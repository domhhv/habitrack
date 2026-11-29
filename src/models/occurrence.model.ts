import type { ZonedDateTime } from '@internationalized/date';
import type { CamelCasedPropertiesDeep } from 'type-fest';

import type { Tables, CompositeTypes } from '@db-types';

import { type Habit } from './habit.model';
import type { OccurrenceMetricValue } from './metric.model';
import type { OccurrenceStockUsage } from './occurrence-stock-usage.model';
import { type Trait } from './trait.model';

export type Streak = CamelCasedPropertiesDeep<CompositeTypes<'streak_info'>>;

export type HabitStats = CamelCasedPropertiesDeep<
  CompositeTypes<'habit_stats'>
>;

type BaseOccurrence = CamelCasedPropertiesDeep<Tables<'occurrences'>>;

type OccurrenceHabit = Pick<Habit, 'name' | 'iconPath'> & {
  trait: Pick<Trait, 'id' | 'name' | 'color'> | null;
};

export type RawOccurrence = BaseOccurrence & {
  habit: OccurrenceHabit;
};

/**
 * The metric values and stock usages of an occurrence. The calendar loads them in the browser
 * after the occurrences, since only the period summary, the day list and the edit form show them.
 */
export type OccurrenceDetails = {
  metricValues: Omit<OccurrenceMetricValue, 'userId' | 'occurrenceId'>[];
  stockUsages: Omit<OccurrenceStockUsage, 'userId' | 'occurrenceId'>[];
};

export type OccurrenceDetailsById = Record<
  RawOccurrence['id'],
  OccurrenceDetails
>;

export type Occurrence = Omit<
  RawOccurrence,
  'occurredAt' | 'createdAt' | 'updatedAt'
> & {
  createdAt: ZonedDateTime;
  isPending?: boolean;
  occurredAt: ZonedDateTime;
  updatedAt: ZonedDateTime | null;
};

export type OccurrenceWithDetails = Occurrence & OccurrenceDetails;

export type OccurrenceSummaryItem = {
  costByCurrency: Record<string, number>;
  count: number;
  habitId: string;
  iconPath: string | null;
  name: string;
  occurrences: Occurrence[];
  traitColor: string;
};
