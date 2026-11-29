import React from 'react';

/**
 * A promise that records how it settled in the same `status`/`value`/`reason` fields React writes
 * on the promises it reads, so `React.use()` returns a settled one without suspending.
 */
type StreamedData<T> = Promise<T> & {
  reason?: unknown;
  status?: 'pending' | 'fulfilled' | 'rejected';
  value?: T;
};

const listeners = new Set<() => void>();
let pendingCount = 0;

const notify = () => {
  listeners.forEach((listener) => {
    listener();
  });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

/**
 * Tracks a loader promise that a page reads after it has rendered: its result for
 * `useStreamedValue`, and its loading state for the global progress bar.
 */
export const streamData = <T>(promise: Promise<T>): Promise<T> => {
  const streamed: StreamedData<T> = promise;

  if (streamed.status) {
    return streamed;
  }

  streamed.status = 'pending';
  pendingCount += 1;
  notify();

  const settle = () => {
    pendingCount -= 1;
    notify();
  };

  streamed.then(
    (value) => {
      streamed.status = 'fulfilled';
      streamed.value = value;
      settle();
    },
    (reason: unknown) => {
      streamed.status = 'rejected';
      streamed.reason = reason;
      settle();
    }
  );

  return streamed;
};

export const streamResolvedData = <T>(value: T): Promise<T> => {
  const streamed: StreamedData<T> = Promise.resolve(value);

  streamed.status = 'fulfilled';
  streamed.value = value;

  return streamed;
};

const isStreamingData = () => {
  return pendingCount > 0;
};

const isNeverStreaming = () => {
  return false;
};

/**
 * True while any streamed loader data is still on its way.
 */
export const useIsStreamingData = () => {
  return React.useSyncExternalStore(
    subscribe,
    isStreamingData,
    isNeverStreaming
  );
};

/**
 * The value of streamed loader data without suspending: `undefined` until it arrives. A rejection
 * is thrown to the route's error boundary.
 */
export const useStreamedValue = <T>(promise: Promise<T> | undefined) => {
  const streamed: StreamedData<T> | undefined = promise;

  const getStatus = () => {
    return streamed?.status;
  };

  const status = React.useSyncExternalStore(subscribe, getStatus, getStatus);

  if (status === 'rejected') {
    throw streamed?.reason;
  }

  return status === 'fulfilled' ? streamed?.value : undefined;
};

const shownLoaderKeys = new Map<string, string>();

/**
 * Records which data a route is showing, such as a calendar range or a habit id, for as long as
 * it's mounted.
 */
export const useShownLoaderKey = (routeId: string, key: string | undefined) => {
  React.useEffect(() => {
    if (key === undefined) {
      return;
    }

    shownLoaderKeys.set(routeId, key);

    return () => {
      if (shownLoaderKeys.get(routeId) === key) {
        shownLoaderKeys.delete(routeId);
      }
    };
  }, [routeId, key]);
};

/**
 * Waits for a loader's streamed data when the route is reloading the data it already shows, as
 * after a write. A navigation to other data still opens at once. A reload commits only once its
 * data has arrived, so the values a pending submission shows stay on screen until the saved ones
 * replace them.
 */
export const waitForShownData = async (
  routeId: string,
  key: string,
  promise: Promise<unknown>
) => {
  if (shownLoaderKeys.get(routeId) === key) {
    await promise;
  }
};
