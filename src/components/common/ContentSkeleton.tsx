import { Skeleton } from '@heroui/react';
import React from 'react';

type ContentSkeletonProps = {
  label: string;
  rows?: number;
};

/**
 * A page body placeholder for data that streams in after the page opens.
 */
const ContentSkeleton = ({ label, rows = 4 }: ContentSkeletonProps) => {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex flex-col gap-4 py-8"
    >
      <Skeleton className="h-8 w-1/3 rounded-lg" />
      {Array.from({ length: rows }, (_, row) => {
        return <Skeleton key={row} className="h-16 w-full rounded-xl" />;
      })}
    </div>
  );
};

export default ContentSkeleton;
