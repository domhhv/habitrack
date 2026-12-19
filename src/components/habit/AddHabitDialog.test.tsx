import {
  act,
  screen,
  render,
  waitFor,
  fireEvent,
} from '@testing-library/react';
import React from 'react';
import { Outlet, createRoutesStub } from 'react-router';
import { it, vi, expect, describe, beforeEach } from 'vitest';

import { useBoundStore } from '@stores';

import AddHabitDialog from './AddHabitDialog';

vi.mock('@hooks', async (importOriginal) => {
  return {
    ...(await importOriginal<object>()),
    useHabits: vi.fn().mockReturnValue({}),
    useTraits: vi.fn().mockReturnValue(['Good', 'Neutral', 'Bad']),
    useUser: vi.fn().mockReturnValue({ id: 'user-1' }),
  };
});

const renderDialog = (action = vi.fn()) => {
  const Stub = createRoutesStub([
    {
      Component: Outlet,
      id: 'app',
      children: [
        { Component: AddHabitDialog, path: '/' },
        {
          path: '/resources/habits',
          action: async ({ request }) => {
            /**
             * Node can't parse a jsdom file back out of a multipart body, so the test reads the
             * raw body and only checks that the icon part is there.
             */
            action(await request.text());

            return { ok: true, toasts: [] };
          },
        },
      ],
    },
  ]);

  render(<Stub initialEntries={['/']} />);
  act(() => {
    useBoundStore.getState().addHabitDialogActions.openAddHabitDialog();
  });

  return action;
};

describe(AddHabitDialog.name, () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn().mockReturnValue('blob:running');
    URL.revokeObjectURL = vi.fn();
  });

  it('shows the default icon and previews a picked one', async () => {
    renderDialog();

    const uploadButton = await screen.findByRole('button', {
      name: 'Upload habit icon',
    });
    const iconInput = screen.getByRole<HTMLInputElement>('habit-icon-input');
    const openPicker = vi.spyOn(iconInput, 'click');

    expect(uploadButton.querySelector('img')).toHaveAttribute(
      'src',
      'https://test-project.supabase.co/storage/v1/object/public/habit_icons/default.png'
    );

    fireEvent.click(uploadButton);

    expect(openPicker).toHaveBeenCalledOnce();

    fireEvent.change(iconInput, {
      target: { files: [new File(['icon'], 'running.png')] },
    });

    expect(uploadButton.querySelector('img')).toHaveAttribute(
      'src',
      'blob:running'
    );
  });

  it('keeps the description and trait collapsed until expanded', async () => {
    renderDialog();

    const toggle = await screen.findByRole('button', {
      name: 'Show more fields',
    });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('add-habit-details')).toHaveAttribute(
      'inert'
    );

    fireEvent.click(toggle);

    expect(
      screen.getByRole('button', { name: 'Hide more fields' })
    ).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('add-habit-details')).not.toHaveAttribute(
      'inert'
    );
  });

  it('posts the habit on Enter with the color of a built-in trait and no metrics', async () => {
    const action = renderDialog();

    const nameInput = await screen.findByPlaceholderText('Enter habit name');
    fireEvent.change(nameInput, { target: { value: 'Running' } });
    const traitInput = screen.getByPlaceholderText(
      'Good, Bad or your own (optional)'
    );
    fireEvent.change(traitInput, { target: { value: 'bad' } });
    fireEvent.blur(traitInput);
    fireEvent.change(screen.getByRole('habit-icon-input'), {
      target: { files: [new File(['icon'], 'running.png')] },
    });

    expect(screen.getByTestId('habit-color-swatch')).toHaveStyle({
      backgroundColor: '#dc2626',
    });

    fireEvent.keyDown(nameInput, { key: 'Enter' });

    await waitFor(() => {
      expect(action).toHaveBeenCalledOnce();
    });
    const body = action.mock.calls[0][0] as string;

    for (const [name, value] of [
      ['intent', 'create-habit'],
      ['habit-name', 'Running'],
      ['trait', 'Bad'],
      ['color', '#dc2626'],
    ]) {
      expect(body).toContain(`name="${name}"\r\n\r\n${value}\r\n`);
    }

    expect(body).toContain('name="icon"; filename=');
    expect(body).not.toContain('metricDefinitions');
    await waitFor(() => {
      expect(useBoundStore.getState().isAddHabitDialogOpen).toBe(false);
    });
  });
});
