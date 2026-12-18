import { it, vi, expect, describe, beforeEach } from 'vitest';

import { listHabitIds, getHabitsStats } from '@services';
import { makeRouteArgs, testSupabaseClient } from '@tests';
import type { SessionUser } from '@utils';

import type { Route } from './+types/HabitsPage';
import { loader } from './HabitsPage';

vi.mock('@services', async (importOriginal) => {
  return {
    ...(await importOriginal<object>()),
    getHabitsStats: vi.fn(),
    listHabitIds: vi.fn(),
  };
});

const HABITS_URL = 'http://localhost/habits';
const user = { id: 'user-1' } as SessionUser;

describe('HabitsPage loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keys the stats of the user habits by habit id', async () => {
    const stat = { habitId: 'habit-1', totalEntries: 3 };
    vi.mocked(listHabitIds).mockResolvedValue(['habit-1']);
    vi.mocked(getHabitsStats).mockResolvedValue([
      stat,
      { habitId: null },
    ] as Awaited<ReturnType<typeof getHabitsStats>>);

    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(HABITS_URL, user)).habitsStats
    ).resolves.toEqual({ 'habit-1': stat });
    expect(getHabitsStats).toHaveBeenCalledWith(
      testSupabaseClient,
      ['habit-1'],
      'UTC'
    );
  });

  it('skips the stats query without habits or a user', async () => {
    vi.mocked(listHabitIds).mockResolvedValue([]);

    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(HABITS_URL, user)).habitsStats
    ).resolves.toEqual({});
    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(HABITS_URL)).habitsStats
    ).resolves.toEqual({});
    expect(getHabitsStats).not.toHaveBeenCalled();
  });

  it('keeps the page usable when the stats fail to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(listHabitIds).mockRejectedValue(new Error('Offline'));

    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(HABITS_URL, user)).habitsStats
    ).resolves.toEqual({});
  });
});
