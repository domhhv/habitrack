import React from 'react';
import { useFetchers, useRouteLoaderData } from 'react-router';

import type { OccurrenceDetailsById } from '@models';
import { applyPendingDetailWrites } from '@services';
import { streamResolvedData, collectPendingCalendarWrites } from '@utils';

import type { clientLoader } from '../pages/CalendarLayout';

const NO_OCCURRENCE_DETAILS = streamResolvedData<OccurrenceDetailsById | null>(
  {}
);

/**
 * Every summary, list item and edit form reads the details, so the merged result is shared
 * between them for as long as the loaded details and the pending writes stay the same.
 */
const mergedOccurrenceDetails = new WeakMap<
  OccurrenceDetailsById,
  { result: OccurrenceDetailsById; signature: string }
>();

/**
 * The metric values and stock usages of the calendar range's occurrences, without the metric
 * values whose removal is still in flight. It suspends until they load, so render it inside a
 * `<Suspense>` boundary. `hasFailed` is true when they couldn't be loaded.
 */
const useOccurrenceDetails = () => {
  const data = useRouteLoaderData<typeof clientLoader>('calendar');
  const loadedDetails = React.use(
    data?.occurrenceDetails ?? NO_OCCURRENCE_DETAILS
  );
  const pendingWrites = collectPendingCalendarWrites(useFetchers());
  const detailsById = loadedDetails ?? {};
  const hasFailed = loadedDetails === null;

  if (!pendingWrites) {
    return { detailsById, hasFailed };
  }

  const signature = JSON.stringify(pendingWrites.removedMetricValues);
  const cached = mergedOccurrenceDetails.get(detailsById);

  if (cached?.signature === signature) {
    return { detailsById: cached.result, hasFailed };
  }

  const result = applyPendingDetailWrites(detailsById, pendingWrites);

  mergedOccurrenceDetails.set(detailsById, { result, signature });

  return { detailsById: result, hasFailed };
};

export default useOccurrenceDetails;
