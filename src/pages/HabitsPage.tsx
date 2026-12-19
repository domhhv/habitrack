import React from 'react';

import { HabitsTable } from '@components';
import type { HabitStats, TypedSupabaseClient } from '@models';
import { listHabitIds, getHabitsStats } from '@services';
import {
  streamData,
  userContext,
  getErrorMessage,
  supabaseContext,
  getRequestTimeZone,
} from '@utils';

import type { Route } from './+types/HabitsPage';

const loadHabitsStats = async (
  supabase: TypedSupabaseClient,
  timeZone: string
) => {
  const habitIds = await listHabitIds(supabase);

  if (habitIds.length === 0) {
    return {};
  }

  const stats = await getHabitsStats(supabase, habitIds, timeZone);

  return Object.fromEntries<HabitStats>(
    stats.flatMap((stat): [string, HabitStats][] => {
      return stat.habitId ? [[stat.habitId, stat]] : [];
    })
  );
};

export const loader = ({ context, request }: Route.LoaderArgs) => {
  if (!context.get(userContext)) {
    return { habitsStats: Promise.resolve({}) };
  }

  return {
    habitsStats: loadHabitsStats(
      context.get(supabaseContext),
      getRequestTimeZone(request)
    ).catch((error) => {
      console.error('Failed to load habit stats', getErrorMessage(error));

      return {};
    }),
  };
};

/**
 * Starts the server load without waiting for it, so the page opens at once with the habits from
 * the app layout and the stats stream into their cells.
 */
export const clientLoader = ({ serverLoader }: Route.ClientLoaderArgs) => {
  return {
    habitsStats: streamData(
      serverLoader().then((data) => {
        return data.habitsStats;
      })
    ),
  };
};

const HabitsPage = ({ loaderData: { habitsStats } }: Route.ComponentProps) => {
  return (
    <>
      <title>My Habits | Habitrack</title>
      <HabitsTable habitsStats={habitsStats} />
    </>
  );
};

export default HabitsPage;
