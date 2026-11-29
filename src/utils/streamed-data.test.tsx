import { act, renderHook } from '@testing-library/react';
import React from 'react';
import { it, expect, describe } from 'vitest';

import {
  streamData,
  useStreamedValue,
  streamResolvedData,
  useIsStreamingData,
} from './streamed-data';

const deferred = <T,>() => {
  let resolve = (_value: T) => {};

  let reject = (_reason: unknown) => {};

  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });

  return { promise, reject, resolve };
};

describe('streamed data', () => {
  it('reads a resolved value at once, also with React.use', () => {
    const data = streamResolvedData('ready');

    expect(
      renderHook(() => {
        return useStreamedValue(data);
      }).result.current
    ).toBe('ready');
    expect(
      renderHook(() => {
        return React.use(data);
      }).result.current
    ).toBe('ready');
  });

  it('is undefined and streaming until the value arrives', async () => {
    const { promise, resolve } = deferred<string>();
    const data = streamData(promise);
    const { result } = renderHook(() => {
      return [useStreamedValue(data), useIsStreamingData()] as const;
    });

    expect(result.current).toEqual([undefined, true]);

    await act(async () => {
      resolve('loaded');
    });

    expect(result.current).toEqual(['loaded', false]);
  });

  it('throws a rejection to the error boundary', async () => {
    const { promise, reject } = deferred<string>();
    const data = streamData(promise);
    const { result } = renderHook(() => {
      try {
        return useStreamedValue(data);
      } catch (error) {
        return error;
      }
    });

    await act(async () => {
      reject(new Error('Offline'));
    });

    expect(result.current).toEqual(new Error('Offline'));
  });
});
