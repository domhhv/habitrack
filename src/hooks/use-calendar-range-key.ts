import { useRouteLoaderData } from 'react-router';

import type { clientLoader } from '../pages/CalendarLayout';

/**
 * Identifies the calendar range on screen. A `<Suspense>` boundary that reads the range's streamed
 * data is keyed with it, so a newly opened range shows the boundary's fallback instead of holding
 * the previous range on screen until its data arrives.
 */
const useCalendarRangeKey = () => {
  return useRouteLoaderData<typeof clientLoader>('calendar')?.rangeKey;
};

export default useCalendarRangeKey;
