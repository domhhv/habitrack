import type { CamelCasedPropertiesDeep } from 'type-fest';

import type { Tables, TablesInsert, TablesUpdate } from '@db-types';

import type { HabitMetric, DistributiveOmit } from './metric.model';
import type { HabitStockWithDefaults } from './stock.model';

type BaseHabit = CamelCasedPropertiesDeep<Tables<'habits'>>;

export type Habit = BaseHabit & {
  metricDefinitions: DistributiveOmit<HabitMetric, 'habitId' | 'userId'>[];
} & {
  stocks: HabitStockWithDefaults[];
};

export type HabitsInsert = CamelCasedPropertiesDeep<TablesInsert<'habits'>>;
export type HabitsUpdate = CamelCasedPropertiesDeep<TablesUpdate<'habits'>>;
