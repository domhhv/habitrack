import { parseDateTime, getLocalTimeZone } from '@internationalized/date';
import React from 'react';
import {
  Outlet,
  replace,
  type ShouldRevalidateFunctionArgs,
} from 'react-router';

import { useCalendarRangeKey } from '@hooks';
import type {
  DaysOfWeek,
  TypedSupabaseClient,
  OccurrenceDetailsById,
} from '@models';
import { ErrorFallbackPage } from '@pages';
import {
  loadCalendarData,
  claimCalendarData,
  primeCalendarData,
  createCalendarData,
  loadCalendarEntries,
  getCachedCalendarData,
  getKnownFirstDayOfWeek,
  getCachedOccurrenceDetails,
  loadCalendarOccurrenceDetails,
} from '@services';
import {
  noop,
  streamData,
  userContext,
  isCalendarView,
  profileContext,
  supabaseContext,
  getCalendarHref,
  type SessionUser,
  getCalendarRange,
  getRequestLocale,
  waitForShownData,
  type CalendarView,
  useShownLoaderKey,
  type CalendarRange,
  getRequestTimeZone,
  streamResolvedData,
  getFocusedCalendarDate,
} from '@utils';

import type { Route } from './+types/CalendarLayout';

const getCalendarView = (request: Request) => {
  const view = new URL(request.url).pathname.split('/')[2];

  if (!isCalendarView(view)) {
    throw replace(getCalendarHref('month'));
  }

  return view;
};

const getRange = (
  view: CalendarView,
  params: Route.LoaderArgs['params'],
  locale: string,
  firstDayOfWeek: DaysOfWeek | undefined,
  timeZone: string
) => {
  return getCalendarRange(
    view,
    getFocusedCalendarDate(view, params, locale, firstDayOfWeek, timeZone),
    locale,
    firstDayOfWeek
  );
};

/**
 * Loads the range on the server for the first visit to the calendar, using the visitor's time
 * zone cookie and language. The entries are a promise, so a document request isn't held up.
 */
export const loader = async ({
  context,
  params,
  request,
}: Route.LoaderArgs) => {
  const view = getCalendarView(request);
  const user = context.get(userContext);
  const firstDayOfWeek = (await context.get(profileContext)())?.firstDayOfWeek;
  const range = getRange(
    view,
    params,
    getRequestLocale(request),
    firstDayOfWeek,
    getRequestTimeZone(request)
  );
  const entries = user
    ? loadCalendarEntries(context.get(supabaseContext), range)
    : Promise.resolve({ notes: [], occurrences: [] });

  entries.catch(noop);

  return {
    entries,
    firstDayOfWeek,
    range: [range[0].toString(), range[1].toString()],
  };
};

const getRangeKey = ([rangeStart, rangeEnd]: CalendarRange) => {
  return `${rangeStart.toString()}_${rangeEnd.toString()}`;
};

/**
 * Starts loading the range's occurrences and notes, and their metric values and stock usages,
 * without waiting for them. A range the browser range cache already holds is returned settled, so
 * it renders at once.
 */
const loadRange = (
  supabase: TypedSupabaseClient,
  user: SessionUser,
  range: CalendarRange,
  loadCalendarDataFor = loadCalendarData
) => {
  const rangeKey = getRangeKey(range);

  if (!user) {
    return {
      calendarData: streamResolvedData(createCalendarData([], [], range)),
      occurrenceDetails: streamResolvedData<OccurrenceDetailsById | null>({}),
      rangeKey,
    };
  }

  const cachedCalendarData = getCachedCalendarData(range);
  const cachedOccurrenceDetails = getCachedOccurrenceDetails(range);

  return {
    rangeKey,
    calendarData: cachedCalendarData
      ? streamResolvedData(cachedCalendarData)
      : streamData(loadCalendarDataFor(supabase, range)),
    occurrenceDetails: cachedOccurrenceDetails
      ? streamResolvedData<OccurrenceDetailsById | null>(
          cachedOccurrenceDetails
        )
      : streamData(loadCalendarOccurrenceDetails(supabase, range)),
  };
};

/**
 * Opens a new range at once and streams its entries into the calendar. A reload of the range
 * already on screen, after a write, waits for its entries instead, so the calendar keeps showing
 * them, with the pending writes applied, until the new ones arrive.
 *
 * Until the app layout has reported the first day of the week, which is on hydration and when
 * entering the app, it seeds the browser range cache from the server loader first.
 */
export const clientLoader = async ({
  context,
  params,
  request,
  serverLoader,
}: Route.ClientLoaderArgs) => {
  const view = getCalendarView(request);
  const supabase = context.get(supabaseContext);
  const user = context.get(userContext);

  claimCalendarData(user?.id ?? null);

  const knownFirstDayOfWeek = getKnownFirstDayOfWeek(user?.id ?? null);
  const locale = navigator.language;
  const serverData = knownFirstDayOfWeek ? null : await serverLoader();
  const range = getRange(
    view,
    params,
    locale,
    knownFirstDayOfWeek
      ? knownFirstDayOfWeek.value
      : serverData?.firstDayOfWeek,
    getLocalTimeZone()
  );
  const loadedRange = loadRange(
    supabase,
    user,
    range,
    serverData
      ? async (client, clientRange) => {
          primeCalendarData(
            [
              parseDateTime(serverData.range[0]),
              parseDateTime(serverData.range[1]),
            ],
            await serverData.entries
          );

          return loadCalendarData(client, clientRange);
        }
      : loadCalendarData
  );

  await waitForShownData(
    'calendar',
    loadedRange.rangeKey,
    loadedRange.calendarData
  );

  return loadedRange;
};

clientLoader.hydrate = true as const;

/**
 * The range comes from the child route's view and date params, but by default a parent only
 * reloads when its own path changes, so any path change re-runs it. The browser range cache keeps
 * that cheap.
 */
export const shouldRevalidate = ({
  currentUrl,
  defaultShouldRevalidate,
  nextUrl,
}: ShouldRevalidateFunctionArgs) => {
  return defaultShouldRevalidate || currentUrl.pathname !== nextUrl.pathname;
};

export const ErrorBoundary = ({ error }: Route.ErrorBoundaryProps) => {
  return (
    <ErrorFallbackPage
      error={error instanceof Error ? error : null}
      title="We couldn't load your calendar. Please try reloading the page."
    />
  );
};

const CalendarLayout = () => {
  useShownLoaderKey('calendar', useCalendarRangeKey());

  return <Outlet />;
};

export default CalendarLayout;
