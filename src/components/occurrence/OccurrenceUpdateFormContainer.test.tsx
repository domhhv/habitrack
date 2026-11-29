import { act, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { createRoutesStub } from 'react-router';
import { it, vi, expect, describe, beforeEach } from 'vitest';

import type { Occurrence } from '@models';

import OccurrenceUpdateFormContainer from './OccurrenceUpdateFormContainer';

const formViewProps = vi.fn();

const occurrenceDetails = vi.hoisted(() => {
  return { current: { detailsById: {}, hasFailed: false } as unknown };
});

const editedOccurrence = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let current: Occurrence | undefined;

  return {
    get: () => {
      return current;
    },
    set: (next: Occurrence) => {
      current = next;
      listeners.forEach((listener) => {
        listener();
      });
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
});

vi.mock('./OccurrenceFormView', () => {
  return {
    default: (props: unknown) => {
      formViewProps(props);

      return null;
    },
  };
});

vi.mock('@hooks', async (importOriginal) => {
  return {
    ...(await importOriginal<object>()),
    useCalendarData: () => {
      return { notesByOccurrenceId: {} };
    },
    useOccurrenceDetails: () => {
      return occurrenceDetails.current;
    },
    useOccurrenceToEdit: () => {
      return React.useSyncExternalStore(
        editedOccurrence.subscribe,
        editedOccurrence.get
      );
    },
  };
});

const occurrence = (id: string, photoPaths: string[]) => {
  return { id, photoPaths } as unknown as Occurrence;
};

const lastProps = () => {
  return formViewProps.mock.lastCall?.[0] as {
    occurrenceToEdit?: Occurrence;
    photoPaths: string[] | null;
  };
};

const showOccurrence = (next: Occurrence) => {
  act(() => {
    editedOccurrence.set(next);
  });
};

const metricValue = {
  createdAt: '2026-10-20T08:00:00.000Z',
  habitMetricId: 'metric-1',
  id: 'value-1',
  updatedAt: null,
  value: { numericValue: 1 },
};

const renderContainer = () => {
  const Stub = createRoutesStub([
    { Component: OccurrenceUpdateFormContainer, path: '/' },
  ]);

  render(<Stub />);
};

describe(OccurrenceUpdateFormContainer.name, () => {
  beforeEach(() => {
    formViewProps.mockClear();
    occurrenceDetails.current = {
      hasFailed: false,
      detailsById: {
        'occurrence-1': { metricValues: [metricValue], stockUsages: [] },
        'occurrence-2': { metricValues: [], stockUsages: [] },
      },
    };
  });

  it('edits the occurrence with its metric values and stock usages', async () => {
    const original = occurrence('occurrence-1', ['a.jpg', 'b.jpg']);
    showOccurrence(original);
    renderContainer();

    await waitFor(() => {
      expect(lastProps()?.occurrenceToEdit).toEqual({
        ...original,
        metricValues: [metricValue],
        stockUsages: [],
      });
    });
  });

  it('keeps the draft source when only the photos change', async () => {
    showOccurrence(occurrence('occurrence-1', ['a.jpg', 'b.jpg']));
    renderContainer();

    await waitFor(() => {
      expect(lastProps()?.occurrenceToEdit).toBeDefined();
    });

    const draftSource = lastProps().occurrenceToEdit;

    showOccurrence(occurrence('occurrence-1', ['b.jpg']));

    expect(lastProps().occurrenceToEdit).toBe(draftSource);
    expect(lastProps().photoPaths).toEqual(['b.jpg']);

    showOccurrence(occurrence('occurrence-2', []));

    expect(lastProps().occurrenceToEdit).toMatchObject({
      id: 'occurrence-2',
      metricValues: [],
      stockUsages: [],
    });
  });

  it('keeps the form closed while the entry has no details record', async () => {
    occurrenceDetails.current = { detailsById: {}, hasFailed: false };
    showOccurrence(occurrence('occurrence-3', []));
    renderContainer();

    expect(
      await screen.findByText(/couldn't load this entry's metrics/)
    ).toBeInTheDocument();
    expect(formViewProps).not.toHaveBeenCalled();
  });

  it('opens the form with the details once they load after a failure', async () => {
    occurrenceDetails.current = { detailsById: {}, hasFailed: true };
    showOccurrence(occurrence('occurrence-1', []));
    renderContainer();

    await screen.findByText(/couldn't load this entry's metrics/);

    occurrenceDetails.current = {
      hasFailed: false,
      detailsById: {
        'occurrence-1': { metricValues: [metricValue], stockUsages: [] },
      },
    };
    showOccurrence(occurrence('occurrence-1', ['a.jpg']));

    await waitFor(() => {
      expect(lastProps()?.occurrenceToEdit).toMatchObject({
        id: 'occurrence-1',
        metricValues: [metricValue],
      });
    });
  });

  it('shows a message instead of the form when the details failed to load', async () => {
    occurrenceDetails.current = { detailsById: {}, hasFailed: true };
    showOccurrence(occurrence('occurrence-1', []));
    renderContainer();

    expect(
      await screen.findByText(/couldn't load this entry's metrics/)
    ).toBeInTheDocument();
    expect(formViewProps).not.toHaveBeenCalled();
  });
});
