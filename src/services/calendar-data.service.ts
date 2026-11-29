import {
  now,
  toZoned,
  parseAbsolute,
  toCalendarDate,
  getLocalTimeZone,
  type ZonedDateTime,
} from '@internationalized/date';
import keyBy from 'lodash.keyby';

import type {
  Note,
  Habit,
  DaysOfWeek,
  Occurrence,
  RawOccurrence,
  TypedSupabaseClient,
  OccurrenceDetailsById,
  PendingCalendarWrites,
  OccurrenceValuesSubmission,
} from '@models';
import {
  isNoteOfPeriod,
  type CalendarRange,
  isNoteOfOccurrence,
  createCalendarRangeCache,
} from '@utils';

import { listNotes } from './notes.service';
import { listOccurrences, listOccurrenceDetails } from './occurrences.service';

const occurrencesCache = createCalendarRangeCache<Occurrence[]>();
const notesCache = createCalendarRangeCache<Note[]>();
const occurrenceDetailsCache =
  createCalendarRangeCache<OccurrenceDetailsById>();

let knownFirstDayOfWeek: {
  userId: string | null;
  value: DaysOfWeek | undefined;
} | null = null;

const toClientOccurrence = (occurrence: RawOccurrence): Occurrence => {
  return {
    ...occurrence,
    createdAt: parseAbsolute(occurrence.createdAt, occurrence.timeZone),
    occurredAt: parseAbsolute(occurrence.occurredAt, occurrence.timeZone),
    updatedAt: occurrence.updatedAt
      ? parseAbsolute(occurrence.updatedAt, occurrence.timeZone)
      : null,
  };
};

const toZonedRange = ([rangeStart, rangeEnd]: CalendarRange) => {
  return [
    toZoned(rangeStart, getLocalTimeZone()),
    toZoned(rangeEnd, getLocalTimeZone()),
  ] as const;
};

const loadOccurrences = (
  supabase: TypedSupabaseClient,
  range: CalendarRange
) => {
  return occurrencesCache.load(range, async () => {
    const [rangeStart, rangeEnd] = toZonedRange(range);
    const occurrences = await listOccurrences(supabase, [rangeStart, rangeEnd]);

    return occurrences.map(toClientOccurrence);
  });
};

/**
 * The metric values and stock usages of a range, from the browser range cache. It resolves to
 * `null` when they can't be loaded, so the calendar still renders without them.
 */
export const loadCalendarOccurrenceDetails = (
  supabase: TypedSupabaseClient,
  range: CalendarRange
): Promise<OccurrenceDetailsById | null> => {
  return occurrenceDetailsCache
    .load(range, () => {
      const [rangeStart, rangeEnd] = toZonedRange(range);

      return listOccurrenceDetails(supabase, [rangeStart, rangeEnd]);
    })
    .catch(() => {
      return null;
    });
};

const loadNotes = (supabase: TypedSupabaseClient, range: CalendarRange) => {
  return notesCache.load(range, () => {
    const [rangeStart, rangeEnd] = toZonedRange(range);

    return listNotes(supabase, [rangeStart, rangeEnd]);
  });
};

const buildOccurrencesByDate = (
  occurrences: Occurrence[],
  [rangeStart, rangeEnd]: CalendarRange
) => {
  const occurrencesByDate: Record<
    string,
    Record<Occurrence['id'], Occurrence>
  > = {};

  for (
    let date = toCalendarDate(rangeStart);
    date.compare(toCalendarDate(rangeEnd)) <= 0;
    date = date.add({ days: 1 })
  ) {
    occurrencesByDate[date.toString()] = {};
  }

  occurrences.forEach((occurrence) => {
    const dateKey = toCalendarDate(occurrence.occurredAt).toString();

    if (occurrencesByDate[dateKey]) {
      occurrencesByDate[dateKey][occurrence.id] = occurrence;
    }
  });

  return occurrencesByDate;
};

export const createCalendarData = (
  rangeOccurrences: Occurrence[],
  notes: Note[],
  range: CalendarRange
) => {
  const [rangeStart, rangeEnd] = toZonedRange(range);
  const occurrences = rangeOccurrences.filter(({ occurredAt }) => {
    return (
      occurredAt.compare(rangeStart) >= 0 && occurredAt.compare(rangeEnd) <= 0
    );
  });
  const periodNotes = notes.filter(isNoteOfPeriod);

  const notesOfKind = (kind: (typeof periodNotes)[number]['periodKind']) => {
    return periodNotes.filter(({ periodKind }) => {
      return periodKind === kind;
    });
  };

  return {
    dayNotes: notesOfKind('day'),
    monthNotes: notesOfKind('month'),
    occurrences,
    occurrencesByDate: buildOccurrencesByDate(occurrences, range),
    periodNotes,
    range,
    weekNotes: notesOfKind('week'),
    notesByOccurrenceId: keyBy(
      notes.filter(isNoteOfOccurrence),
      'occurrenceId'
    ),
  };
};

export type CalendarData = ReturnType<typeof createCalendarData>;

const toOccurrenceHabit = (habit: Habit): Occurrence['habit'] => {
  return {
    iconPath: habit.iconPath,
    name: habit.name,
    trait:
      habit.trait && habit.traitId
        ? { ...habit.trait, id: habit.traitId }
        : null,
  };
};

const applyOccurrenceValues = (
  occurrence: Occurrence,
  values: OccurrenceValuesSubmission,
  photoPaths: string[],
  habits: Record<Habit['id'], Habit>
): Occurrence => {
  const habit = habits[values.selectedHabitId];
  const allPhotoPaths = [...(occurrence.photoPaths ?? []), ...photoPaths];

  return {
    ...occurrence,
    habit: habit ? toOccurrenceHabit(habit) : occurrence.habit,
    habitId: values.selectedHabitId,
    hasSpecificTime: values.hasSpecificTime,
    isPending: true,
    occurredAt: parseAbsolute(values.occurredAt, occurrence.timeZone),
    photoPaths: allPhotoPaths.length > 0 ? allPhotoPaths : null,
  };
};

const createPendingOccurrence = (
  id: string,
  values: OccurrenceValuesSubmission,
  photoPaths: string[],
  habits: Record<Habit['id'], Habit>
): Occurrence | null => {
  const habit = habits[values.selectedHabitId];
  const timeZone = getLocalTimeZone();

  if (!habit) {
    return null;
  }

  return applyOccurrenceValues(
    {
      cost: null,
      createdAt: now(timeZone),
      currency: null,
      habit: toOccurrenceHabit(habit),
      habitId: habit.id,
      hasSpecificTime: values.hasSpecificTime,
      id,
      occurredAt: now(timeZone),
      photoPaths: null,
      timeZone,
      updatedAt: null,
      userId: habit.userId,
    },
    values,
    photoPaths,
    habits
  );
};

const getPendingNoteFields = () => {
  return { createdAt: new Date().toISOString(), updatedAt: null, userId: '' };
};

const applyPendingOccurrenceWrites = (
  occurrences: Occurrence[],
  writes: PendingCalendarWrites,
  habits: Record<Habit['id'], Habit>
) => {
  const deletedIds = new Set(writes.deletedOccurrenceIds);
  const updatesById = keyBy(writes.updatedOccurrences, 'occurrenceId');

  const nextOccurrences = occurrences
    .filter(({ id }) => {
      return !deletedIds.has(id);
    })
    .map((occurrence) => {
      const update = updatesById[occurrence.id];

      return update
        ? applyOccurrenceValues(
            occurrence,
            update.values,
            update.photoPaths,
            habits
          )
        : occurrence;
    });

  writes.createdOccurrences.forEach(({ id, photoPaths, values }) => {
    const occurrence = createPendingOccurrence(id, values, photoPaths, habits);

    if (occurrence) {
      nextOccurrences.push(occurrence);
    }
  });

  return nextOccurrences;
};

const applyPendingNoteWrites = (
  notes: Note[],
  writes: PendingCalendarWrites
) => {
  const deletedIds = new Set(writes.deletedNoteIds);
  const contentById = new Map(
    writes.updatedNotes.map(({ content, noteId }) => {
      return [noteId, content];
    })
  );
  const occurrenceNoteContent = new Map(
    [...writes.createdOccurrences, ...writes.updatedOccurrences].map(
      (write) => {
        return [
          'occurrenceId' in write ? write.occurrenceId : write.id,
          write.values.note.trim(),
        ];
      }
    )
  );

  const nextNotes: Note[] = notes.flatMap((note) => {
    if (deletedIds.has(note.id)) {
      return [];
    }

    const occurrenceId = isNoteOfOccurrence(note) ? note.occurrenceId : null;

    if (occurrenceId && occurrenceNoteContent.has(occurrenceId)) {
      const content = occurrenceNoteContent.get(occurrenceId);

      occurrenceNoteContent.delete(occurrenceId);

      return content ? [{ ...note, content }] : [];
    }

    const content = contentById.get(note.id);

    return [content === undefined ? note : { ...note, content }];
  });

  occurrenceNoteContent.forEach((content, occurrenceId) => {
    if (content) {
      nextNotes.push({
        ...getPendingNoteFields(),
        content,
        id: `pending-note-${occurrenceId}`,
        occurrenceId,
      });
    }
  });

  writes.createdNotes.forEach((note) => {
    nextNotes.push({ ...getPendingNoteFields(), ...note });
  });

  return nextNotes;
};

/**
 * Hides the metric values whose removal is still in flight.
 */
export const applyPendingDetailWrites = (
  detailsById: OccurrenceDetailsById,
  { removedMetricValues }: PendingCalendarWrites
): OccurrenceDetailsById => {
  if (removedMetricValues.length === 0) {
    return detailsById;
  }

  const nextDetailsById = { ...detailsById };

  removedMetricValues.forEach(({ habitMetricId, occurrenceId }) => {
    const details = nextDetailsById[occurrenceId];

    if (details) {
      nextDetailsById[occurrenceId] = {
        ...details,
        metricValues: details.metricValues.filter((metricValue) => {
          return metricValue.habitMetricId !== habitMetricId;
        }),
      };
    }
  });

  return nextDetailsById;
};

/**
 * Shows calendar writes that are still in flight: logged and edited entries, removed entries,
 * and day, week and month notes. A failed write drops out of the pending writes,
 * so the calendar falls back to the loaded data.
 */
export const applyPendingCalendarWrites = (
  data: CalendarData,
  writes: PendingCalendarWrites,
  habits: Record<Habit['id'], Habit>
): CalendarData => {
  return createCalendarData(
    applyPendingOccurrenceWrites(data.occurrences, writes, habits),
    applyPendingNoteWrites(
      [...data.periodNotes, ...Object.values(data.notesByOccurrenceId)],
      writes
    ),
    data.range
  );
};

export const loadCalendarData = async (
  supabase: TypedSupabaseClient,
  range: CalendarRange
) => {
  const [occurrences, notes] = await Promise.all([
    loadOccurrences(supabase, range),
    loadNotes(supabase, range),
  ]);

  return createCalendarData(occurrences, notes, range);
};

/**
 * The range's calendar data when the browser range cache already holds it, so a navigation to a
 * range seen before renders it at once.
 */
export const getCachedCalendarData = (range: CalendarRange) => {
  const occurrences = occurrencesCache.get(range);
  const notes = notesCache.get(range);

  return occurrences && notes
    ? createCalendarData(occurrences, notes, range)
    : undefined;
};

export const getCachedOccurrenceDetails = (range: CalendarRange) => {
  return occurrenceDetailsCache.get(range);
};

export const invalidateCalendarOccurrences = () => {
  occurrencesCache.clear();
  occurrenceDetailsCache.clear();
};

export const invalidateCalendarNotes = () => {
  notesCache.clear();
};

export const clearCalendarData = () => {
  occurrencesCache.clear();
  occurrenceDetailsCache.clear();
  notesCache.clear();
};

let calendarDataUserId: string | null | undefined;

/**
 * Clears the caches when they were filled for another user. Server actions sign users in and out
 * without an auth event in the browser, so the calendar loader checks this on every load.
 */
export const claimCalendarData = (userId: string | null) => {
  if (calendarDataUserId !== undefined && calendarDataUserId !== userId) {
    clearCalendarData();
  }

  calendarDataUserId = userId;
};

/**
 * The app layout reports the signed-in user's first day of the week once its data loads, so the
 * calendar can work out later ranges in the browser without asking the server.
 */
export const rememberCalendarFirstDayOfWeek = (
  userId: string | null,
  firstDayOfWeek: DaysOfWeek | undefined
) => {
  knownFirstDayOfWeek = { userId, value: firstDayOfWeek };
};

export const getKnownFirstDayOfWeek = (userId: string | null) => {
  return knownFirstDayOfWeek?.userId === userId ? knownFirstDayOfWeek : null;
};

/**
 * Server-side load of a range's raw entries. The query reaches one day past each end of the
 * range in UTC, so it covers the range in every time zone, and the browser trims it to its own.
 */
export const loadCalendarEntries = async (
  supabase: TypedSupabaseClient,
  [rangeStart, rangeEnd]: CalendarRange
) => {
  const queryRange = [
    toZoned(rangeStart.subtract({ days: 1 }), 'UTC'),
    toZoned(rangeEnd.add({ days: 1 }), 'UTC'),
  ] as [ZonedDateTime, ZonedDateTime];
  const [occurrences, notes] = await Promise.all([
    listOccurrences(supabase, queryRange),
    listNotes(supabase, queryRange),
  ]);

  return { notes, occurrences };
};

export type CalendarEntries = Awaited<ReturnType<typeof loadCalendarEntries>>;

export const primeCalendarData = (
  range: CalendarRange,
  { notes, occurrences }: CalendarEntries
) => {
  occurrencesCache.prime(range, occurrences.map(toClientOccurrence));
  notesCache.prime(range, notes);
};
