import type { UserIdentity } from '@supabase/supabase-js';
import { it, vi, expect, describe, beforeEach } from 'vitest';

import {
  deleteUser,
  updateUser,
  patchProfile,
  unlinkIdentity,
  getUserIdentities,
} from '@services';
import { makeRouteArgs, testSupabaseClient } from '@tests';
import type { SessionUser } from '@utils';

import type { Route } from './+types/SettingsPage';
import { loader, action } from './SettingsPage';

vi.mock('@services', async (importOriginal) => {
  return {
    ...(await importOriginal<object>()),
    deleteUser: vi.fn(),
    getUserIdentities: vi.fn(),
    linkGoogleIdentity: vi.fn(),
    patchProfile: vi.fn(),
    unlinkIdentity: vi.fn(),
    updateUser: vi.fn(),
  };
});

const SETTINGS_URL = 'http://localhost/settings';
const user = { email: 'new@email.com', id: 'user-1' } as SessionUser;
const googleIdentity = {
  identity_id: 'identity-google',
  provider: 'google',
} as UserIdentity;

const submit = (fields: Record<string, string>, sessionUser = user) => {
  const body = new FormData();

  Object.entries(fields).forEach(([key, value]) => {
    body.set(key, value);
  });

  return action(
    makeRouteArgs<Route.ActionArgs>(SETTINGS_URL, sessionUser, {
      body,
      method: 'POST',
    })
  );
};

describe('SettingsPage loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips identities for signed-out users', async () => {
    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(SETTINGS_URL)).connectedIdentities
    ).resolves.toEqual({ identities: [], loadError: null });
    expect(getUserIdentities).not.toHaveBeenCalled();
  });

  it('returns the connected identities', async () => {
    vi.mocked(getUserIdentities).mockResolvedValue([googleIdentity]);

    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(SETTINGS_URL, user))
        .connectedIdentities
    ).resolves.toEqual({ identities: [googleIdentity], loadError: null });
  });

  it('keeps the page usable when identities fail to load', async () => {
    vi.mocked(getUserIdentities).mockRejectedValue(new Error('Offline'));

    await expect(
      loader(makeRouteArgs<Route.LoaderArgs>(SETTINGS_URL, user))
        .connectedIdentities
    ).resolves.toEqual({ identities: [], loadError: 'Offline' });
  });
});

describe('SettingsPage action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unknown intents and signed-out users', async () => {
    await expect(submit({ intent: 'toString' })).resolves.toMatchObject({
      init: { status: 400 },
    });
    await expect(
      submit({ intent: 'update-profile' }, null)
    ).resolves.toMatchObject({ init: { status: 400 } });
    expect(patchProfile).not.toHaveBeenCalled();
  });

  it('patches only the submitted profile fields', async () => {
    await expect(
      submit({ firstDayOfWeek: 'sun', intent: 'update-profile', name: 'Dom' })
    ).resolves.toEqual({
      intent: 'update-profile',
      ok: true,
      toasts: [{ title: 'Account updated', variant: 'success' }],
    });
    expect(patchProfile).toHaveBeenCalledWith(testSupabaseClient, 'user-1', {
      firstDayOfWeek: 'sun',
      name: 'Dom',
    });
  });

  it('updates the auth user with the submitted email and password', async () => {
    await submit({
      email: 'me@email.com',
      intent: 'update-user',
      password: 'secret',
    });

    expect(updateUser).toHaveBeenCalledWith(
      testSupabaseClient,
      'http://localhost',
      { email: 'me@email.com', password: 'secret' }
    );
  });

  it('returns field errors and writes nothing for invalid profile values', async () => {
    await expect(
      submit({
        defaultCurrency: 'XYZ',
        firstDayOfWeek: 'wed',
        intent: 'update-profile',
        name: 'Dom',
      })
    ).resolves.toMatchObject({
      init: { status: 400 },
      data: {
        ok: false,
        fieldErrors: {
          defaultCurrency: 'Choose one of the listed currencies',
          firstDayOfWeek: 'Choose Sunday or Monday',
        },
      },
    });
    expect(patchProfile).not.toHaveBeenCalled();
  });

  it('returns field errors for an invalid email and a short password', async () => {
    await expect(
      submit({ email: 'not-an-email', intent: 'update-user', password: '123' })
    ).resolves.toMatchObject({
      init: { status: 400 },
      data: {
        fieldErrors: {
          email: 'Enter a valid email address',
          password: 'Use at least 6 characters',
        },
      },
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('leaves out an unchanged email and skips the update when nothing changed', async () => {
    await submit({
      email: 'new@email.com',
      intent: 'update-user',
      password: 'secret',
    });

    expect(updateUser).toHaveBeenCalledWith(
      testSupabaseClient,
      'http://localhost',
      { password: 'secret' }
    );

    vi.mocked(updateUser).mockClear();

    await expect(
      submit({ email: 'new@email.com', intent: 'update-user', password: '' })
    ).resolves.toEqual({ intent: 'update-user', ok: true, toasts: [] });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('syncs the confirmed email from the session to the profile', async () => {
    await submit({ intent: 'sync-email' });

    expect(patchProfile).toHaveBeenCalledWith(testSupabaseClient, 'user-1', {
      email: 'new@email.com',
    });
  });

  it('deletes the account and goes to login', async () => {
    const result = (await submit({ intent: 'delete-account' })) as Response;

    expect(deleteUser).toHaveBeenCalledOnce();
    expect(result.headers.get('Location')).toBe('/login');
    expect(result.headers.get('Set-Cookie')).toMatch(/^flash=/);
  });

  it('unlinks the submitted identity', async () => {
    vi.mocked(getUserIdentities).mockResolvedValue([googleIdentity]);

    await submit({
      identityId: 'identity-google',
      intent: 'unlink-identity',
    });

    expect(unlinkIdentity).toHaveBeenCalledWith(
      testSupabaseClient,
      googleIdentity
    );
  });

  it('returns the error when the identity is no longer connected', async () => {
    vi.mocked(getUserIdentities).mockResolvedValue([]);

    await expect(
      submit({ identityId: 'identity-google', intent: 'unlink-identity' })
    ).resolves.toMatchObject({
      init: { status: 400 },
      data: {
        error: 'This account is no longer connected',
        intent: 'unlink-identity',
        ok: false,
        toasts: [
          {
            description: 'This account is no longer connected',
            title: 'Failed to unlink Google account',
            variant: 'danger',
          },
        ],
      },
    });
    expect(unlinkIdentity).not.toHaveBeenCalled();
  });
});
