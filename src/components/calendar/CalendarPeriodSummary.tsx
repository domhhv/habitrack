import { cn, Spinner, Disclosure } from '@heroui/react';
import type { CalendarDate } from '@internationalized/date';
import { NotePencilIcon } from '@phosphor-icons/react';
import React from 'react';

import { CustomButton } from '@components';
import { useScreenWidth, useCalendarRangeKey } from '@hooks';
import type {
  NoteOfPeriod,
  NotePeriodKind,
  OccurrenceSummaryItem,
} from '@models';
import { useNoteDrawerActions } from '@stores';

import CalendarPeriodSummaryList from './CalendarPeriodSummaryList';

type CalendarPeriodSummaryProps = {
  className?: string;
  kind: NonNullable<NotePeriodKind>;
  note: NoteOfPeriod | undefined;
  occurrenceSummary: OccurrenceSummaryItem[];
  startDate: CalendarDate | null;
};

const CalendarPeriodSummary = ({
  className,
  kind,
  note,
  occurrenceSummary,
  startDate,
}: CalendarPeriodSummaryProps) => {
  const rangeKey = useCalendarRangeKey();
  const { openNoteDrawer } = useNoteDrawerActions();
  const { isDesktop } = useScreenWidth();
  const [summaryToggle, setSummaryToggle] = React.useState<boolean | null>(
    null
  );
  const totalLogged = occurrenceSummary.reduce((total, { count }) => {
    return total + count;
  }, 0);

  return (
    <div className={cn('space-y-4', className)}>
      {note && startDate && (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="text-lg font-semibold text-stone-700 dark:text-stone-200">
              Note
            </h4>
            <CustomButton
              size="sm"
              isIconOnly
              variant="ghost"
              aria-label="Edit weekly note"
              className="text-accent h-5 w-5 min-w-fit rounded-md"
              onPress={() => {
                openNoteDrawer(startDate, kind);
              }}
            >
              <NotePencilIcon size={18} weight="bold" />
            </CustomButton>
          </div>
          <p className="line-clamp-4 text-stone-500 dark:text-stone-400">
            {note.content}
          </p>
        </div>
      )}
      {!note && startDate && (
        <CustomButton
          fullWidth
          variant="secondary"
          className="max-md:h-7 max-md:text-xs"
          onPress={() => {
            openNoteDrawer(startDate, kind);
          }}
        >
          <NotePencilIcon size={14} weight="bold" />
          Add a note about this {kind}
        </CustomButton>
      )}
      <Disclosure
        onExpandedChange={setSummaryToggle}
        isExpanded={summaryToggle ?? isDesktop}
      >
        <Disclosure.Heading>
          <Disclosure.Trigger className="flex w-full items-center gap-2 text-sm font-semibold text-stone-700 dark:text-stone-200">
            Summary
            <span className="font-normal text-stone-400 dark:text-stone-500">
              {totalLogged} logged
            </span>
            <Disclosure.Indicator className="ml-auto size-4" />
          </Disclosure.Trigger>
        </Disclosure.Heading>
        <Disclosure.Content>
          <Disclosure.Body className="space-y-1.5 pt-2">
            <React.Suspense
              key={rangeKey}
              fallback={
                <Spinner
                  size="sm"
                  className="mx-auto flex"
                  aria-label="Loading summary"
                />
              }
            >
              <CalendarPeriodSummaryList
                kind={kind}
                occurrenceSummary={occurrenceSummary}
              />
            </React.Suspense>
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </div>
  );
};

export default CalendarPeriodSummary;
