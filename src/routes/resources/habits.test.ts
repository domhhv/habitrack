import { it, vi, expect, describe, beforeEach } from 'vitest';

import { deleteFile, createHabit, uploadHabitIcon } from '@services';
import { makeRouteArgs, testSupabaseClient } from '@tests';
import type { SessionUser } from '@utils';

import type { Route } from './+types/habits';
import { action } from './habits';

vi.mock('@services', async (importOriginal) => {
  return {
    ...(await importOriginal<object>()),
    createHabit: vi.fn(),
    deleteFile: vi.fn(),
    uploadHabitIcon: vi.fn(),
  };
});

const HABITS_URL = 'http://localhost/resources/habits';
const user = { id: 'user-1' } as SessionUser;

describe('habits resource action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const iconForm = () => {
    const body = new FormData();
    body.set('intent', 'create-habit');
    body.set('habit-name', 'Running');
    body.set('description', 'Morning runs');
    body.set('trait', ' Good ');
    body.set('color', '16A34A');
    body.set('icon', new File(['icon'], 'icon.png', { type: 'image/png' }));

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

  it('creates a habit with its icon in one call', async () => {
    vi.mocked(uploadHabitIcon).mockResolvedValue('user-1/icon.png');
    vi.mocked(createHabit).mockResolvedValue('habit-1');

    await expect(iconForm()).resolves.toMatchObject({ ok: true });
    expect(uploadHabitIcon).toHaveBeenCalledWith(
      testSupabaseClient,
      'user-1',
      expect.objectContaining({ name: 'icon.png' })
    );
    expect(createHabit).toHaveBeenCalledWith(testSupabaseClient, {
      color: '#16a34a',
      description: 'Morning runs',
      iconPath: 'user-1/icon.png',
      name: 'Running',
      trait: 'Good',
    });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('deletes the uploaded icon when the habit could not be created', async () => {
    vi.mocked(uploadHabitIcon).mockResolvedValue('user-1/icon.png');
    vi.mocked(createHabit).mockRejectedValue(new Error('Duplicate'));
    vi.mocked(deleteFile).mockResolvedValue(true);

    await expect(iconForm()).resolves.toMatchObject({
      error: 'Duplicate',
      ok: false,
    });
    expect(deleteFile).toHaveBeenCalledWith(
      testSupabaseClient,
      'habit_icons',
      'user-1/icon.png'
    );
  });

  const submitHabit = (
    fields: Record<string, string>,
    sessionUser: SessionUser = user
  ) => {
    return action(
      makeRouteArgs<Route.ActionArgs>(HABITS_URL, sessionUser, {
        body: new URLSearchParams({ intent: 'create-habit', ...fields }),
        method: 'POST',
      })
    );
  };

  it('returns field errors for a blank name and a long description', async () => {
    await expect(
      submitHabit({ description: 'a'.repeat(101), 'habit-name': '  ' })
    ).resolves.toMatchObject({
      init: { status: 400 },
      data: {
        fieldErrors: {
          description: 'Keep it to 100 characters',
          'habit-name': 'Give the habit a name',
        },
      },
    });
    expect(createHabit).not.toHaveBeenCalled();
  });

  it('returns a field error for a missing or long name', async () => {
    await expect(submitHabit({})).resolves.toMatchObject({
      data: { fieldErrors: { 'habit-name': 'Give the habit a name' } },
    });
    await expect(
      submitHabit({ 'habit-name': 'a'.repeat(51) })
    ).resolves.toMatchObject({
      data: { fieldErrors: { 'habit-name': 'Keep it to 50 characters' } },
    });
    expect(createHabit).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor to log in', async () => {
    await expect(
      submitHabit({ 'habit-name': 'Running' }, null)
    ).resolves.toMatchObject({ init: { status: 401 } });
    expect(createHabit).not.toHaveBeenCalled();
  });

  it('rejects an unknown intent', async () => {
    await expect(submitHabit({ intent: 'rename' })).resolves.toMatchObject({
      data: { error: 'Unsupported habits request' },
      init: { status: 400 },
    });
  });

  it('reports the failure without a 4xx so loaders still revalidate', async () => {
    vi.mocked(createHabit).mockRejectedValue(new Error('Duplicate'));

    await expect(
      submitHabit({ 'habit-name': 'Running' })
    ).resolves.toMatchObject({
      error: 'Duplicate',
      ok: false,
    });
  });
});
