import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { it, vi, expect, describe } from 'vitest';

import { makeTestHabit } from '@tests';

import CalendarFilters from './CalendarFilters';

const { changeCalendarFilters } = vi.hoisted(() => {
  return { changeCalendarFilters: vi.fn() };
});

vi.mock('@hooks', async (importOriginal) => {
  const good = makeTestHabit({ id: 'habit-1', name: 'Running', trait: 'Good' });
  const toggleAll = makeTestHabit({
    id: 'habit-2',
    name: 'Coffee',
    trait: 'toggle-all',
  });

  return {
    ...(await importOriginal<object>()),
    useScreenWidth: vi.fn().mockReturnValue({ isDesktop: true }),
    useUser: vi.fn().mockReturnValue({ id: 'user-1' }),
    useHabits: vi
      .fn()
      .mockReturnValue({ [good.id]: good, [toggleAll.id]: toggleAll }),
  };
});

vi.mock('@stores', () => {
  return {
    useCalendarFiltersChange: vi.fn().mockReturnValue(changeCalendarFilters),
    useCalendarFilters: vi.fn().mockReturnValue({
      hiddenHabitIds: [],
      hiddenTraits: [],
      isShownOnMobile: false,
    }),
  };
});

describe(CalendarFilters.name, () => {
  it('hides a trait named like the select-all control without hiding the others', () => {
    render(<CalendarFilters />);

    fireEvent.click(screen.getByRole('button', { name: /Filter by traits/ }));
    fireEvent.click(screen.getByRole('option', { name: 'toggle-all' }));

    expect(changeCalendarFilters).toHaveBeenCalledWith(
      expect.objectContaining({ hiddenTraits: ['toggle-all'] })
    );
  });
});
