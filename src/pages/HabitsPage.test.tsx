import { it, vi, expect, describe, beforeEach } from 'vitest';

import {
  deleteFile,
  listHabitIds,
  getHabitsStats,
  uploadHabitIcon,
  createHabitWithMetrics,
} from '@services';
import { makeRouteArgs, testSupabaseClient } from '@tests';
import type { SessionUser } from '@utils';

import type { Route } from './+types/HabitsPage';
import { loader, action } from './HabitsPage';

vi.mock('@services', async (importOriginal) => {
  return {
    ...(await importOriginal<object>()),
    createHabitWithMetrics: vi.fn(),
    deleteFile: vi.fn(),
    getHabitsStats: vi.fn(),
    listHabitIds: vi.fn(),
    uploadHabitIcon: vi.fn(),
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

describe('HabitsPage action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const iconForm = () => {
    const body = new FormData();
    body.set('intent', 'create-habit');
    body.set('name', 'Running');
    body.set('description', 'Morning runs');
    body.set('trait', ' Good ');
    body.set('color', '16A34A');
    body.set('icon', new File(['icon'], 'icon.png', { type: 'image/png' }));
    body.set(
      'metricDefinitions',
      JSON.stringify([
        {
          config: {},
          id: 'form-1',
          isRequired: false,
          name: 'Distance',
          presetName: '',
          sortOrder: 0,
          type: 'number',
        },
      ])
    );

    return action({
      ...makeRouteArgs<Route.ActionArgs>(HABITS_URL, user),
      request: {
        headers: new Headers(),
        formData: () => {
          return Promise.resolve(body);
        },
      } as unknown as Request,
    });
  };

  it('creates a habit with its icon and metric definitions in one call', async () => {
    vi.mocked(uploadHabitIcon).mockResolvedValue('user-1/icon.png');
    vi.mocked(createHabitWithMetrics).mockResolvedValue('habit-1');

    await expect(iconForm()).resolves.toMatchObject({ ok: true });
    expect(uploadHabitIcon).toHaveBeenCalledWith(
      testSupabaseClient,
      'user-1',
      expect.objectContaining({ name: 'icon.png' })
    );
    expect(createHabitWithMetrics).toHaveBeenCalledWith(
      testSupabaseClient,
      {
        color: '#16a34a',
        description: 'Morning runs',
        iconPath: 'user-1/icon.png',
        name: 'Running',
        trait: 'Good',
      },
      [
        {
          config: {},
          isRequired: false,
          name: 'Distance',
          sortOrder: 0,
          type: 'number',
        },
      ]
    );
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('deletes the uploaded icon when the habit could not be created', async () => {
    vi.mocked(uploadHabitIcon).mockResolvedValue('user-1/icon.png');
    vi.mocked(createHabitWithMetrics).mockRejectedValue(
      new Error('Malformed metric')
    );
    vi.mocked(deleteFile).mockResolvedValue(true);

    await expect(iconForm()).resolves.toMatchObject({
      error: 'Malformed metric',
      ok: false,
    });
    expect(deleteFile).toHaveBeenCalledWith(
      testSupabaseClient,
      'habit_icons',
      'user-1/icon.png'
    );
  });

  const submitHabit = (fields: Record<string, string>) => {
    return action(
      makeRouteArgs<Route.ActionArgs>(HABITS_URL, user, {
        body: new URLSearchParams({ intent: 'create-habit', ...fields }),
        method: 'POST',
      })
    );
  };

  it('returns field errors for a blank name and a long description', async () => {
    await expect(
      submitHabit({ description: 'a'.repeat(101), name: '  ' })
    ).resolves.toMatchObject({
      init: { status: 400 },
      data: {
        fieldErrors: {
          description: 'Keep it to 100 characters',
          name: 'Give the habit a name',
        },
      },
    });
    expect(createHabitWithMetrics).not.toHaveBeenCalled();
  });

  it('rejects unreadable metric definitions without writing', async () => {
    await expect(
      submitHabit({ metricDefinitions: '{', name: 'Running' })
    ).resolves.toMatchObject({ ok: false });
    expect(createHabitWithMetrics).not.toHaveBeenCalled();
  });

  it('rejects an unknown intent', async () => {
    await expect(submitHabit({ intent: 'rename' })).resolves.toMatchObject({
      data: { error: 'Unsupported habits request' },
      init: { status: 400 },
    });
  });

  it('reports the failure without a 4xx so loaders still revalidate', async () => {
    vi.mocked(createHabitWithMetrics).mockRejectedValue(new Error('Duplicate'));

    await expect(submitHabit({ name: 'Running' })).resolves.toMatchObject({
      error: 'Duplicate',
      ok: false,
    });
  });
});
