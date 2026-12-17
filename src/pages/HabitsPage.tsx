import React from 'react';
import { data } from 'react-router';

import { HabitsTable } from '@components';
import {
  StorageBuckets,
  type HabitStats,
  type TypedSupabaseClient,
  type FormMetricDefinitions,
} from '@models';
import {
  deleteFile,
  listHabitIds,
  getHabitsStats,
  uploadHabitIcon,
  createHabitWithMetrics,
} from '@services';
import {
  noop,
  runAction,
  streamData,
  getFormJson,
  getFormText,
  userContext,
  getErrorMessage,
  supabaseContext,
  assertValidFields,
  getRequestTimeZone,
  normalizeHabitColor,
  getHabitFieldErrors,
  buildHabitMetricDefinition,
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

const addHabit = async (
  supabase: TypedSupabaseClient,
  formData: FormData,
  userId: string
) => {
  assertValidFields(getHabitFieldErrors(formData));

  const icon = formData.get('icon');
  const metricDefinitions = getFormJson<FormMetricDefinitions[]>(
    formData,
    'metricDefinitions',
    []
  );

  if (!Array.isArray(metricDefinitions)) {
    throw new Error('The metric definitions could not be read');
  }

  const metrics = metricDefinitions.map(buildHabitMetricDefinition);
  const iconPath =
    icon instanceof File && icon.size > 0
      ? await uploadHabitIcon(supabase, userId, icon)
      : '';

  try {
    await createHabitWithMetrics(
      supabase,
      {
        color: normalizeHabitColor(getFormText(formData, 'color')),
        description: getFormText(formData, 'description'),
        iconPath,
        name: getFormText(formData, 'name'),
        trait: getFormText(formData, 'trait') || null,
      },
      metrics
    );
  } catch (error) {
    if (iconPath) {
      await deleteFile(supabase, StorageBuckets.HABIT_ICONS, iconPath).catch(
        noop
      );
    }

    throw error;
  }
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

export const action = async ({ context, request }: Route.ActionArgs) => {
  const supabase = context.get(supabaseContext);
  const user = context.get(userContext);

  if (!user) {
    return data(
      { error: 'Please log in to your account first', ok: false as const },
      { status: 401 }
    );
  }

  const formData = await request.formData();

  switch (formData.get('intent')) {
    case 'create-habit':
      return runAction(addHabit(supabase, formData, user.id), 'add_habit');

    default:
      return data(
        { error: 'Unsupported habits request', ok: false as const },
        { status: 400 }
      );
  }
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
