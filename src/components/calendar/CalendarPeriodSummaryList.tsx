import React from 'react';

import { useHabits, useOccurrenceDetails } from '@hooks';
import type { NotePeriodKind, OccurrenceSummaryItem } from '@models';
import { StorageBuckets } from '@models';
import { getPublicUrl } from '@services';
import { buildMetricTotals } from '@utils';

type CalendarPeriodSummaryListProps = {
  kind: NonNullable<NotePeriodKind>;
  occurrenceSummary: OccurrenceSummaryItem[];
};

/**
 * The period's habits with their metric totals and costs. It reads the occurrences' metric values
 * and stock usages, which load after the calendar, so it suspends until they arrive.
 */
const CalendarPeriodSummaryList = ({
  kind,
  occurrenceSummary,
}: CalendarPeriodSummaryListProps) => {
  const habits = useHabits();
  const { detailsById, hasFailed } = useOccurrenceDetails();

  const metricTotals = React.useMemo(() => {
    return buildMetricTotals(occurrenceSummary, detailsById, habits);
  }, [occurrenceSummary, detailsById, habits]);

  const stockCostsByHabit = React.useMemo(() => {
    const result: Record<
      string,
      { avgCost: number; currency: string; name: string; totalCost: number }[]
    > = {};

    for (const { habitId, occurrences } of occurrenceSummary) {
      const habitStocks = habits[habitId]?.stocks ?? [];
      const stocksById = new Map(
        habitStocks.map((stock) => {
          return [stock.id, stock];
        })
      );

      const periodUsageByStock = new Map<string, number>();

      for (const occurrence of occurrences) {
        for (const usage of detailsById[occurrence.id]?.stockUsages ?? []) {
          periodUsageByStock.set(
            usage.habitStockId,
            (periodUsageByStock.get(usage.habitStockId) ?? 0) + 1
          );
        }
      }

      for (const [habitStockId, periodUsageCount] of periodUsageByStock) {
        const stock = stocksById.get(habitStockId);

        if (
          !stock ||
          !stock.isDepleted ||
          stock.cost === null ||
          stock.usageCount === 0 ||
          stock.totalItems !== null
        ) {
          continue;
        }

        const avgCost = stock.cost / stock.usageCount;
        const entries = result[habitId] ?? [];

        entries.push({
          avgCost,
          currency: stock.currency,
          name: stock.name,
          totalCost: avgCost * periodUsageCount,
        });
        result[habitId] = entries;
      }
    }

    return result;
  }, [occurrenceSummary, detailsById, habits]);

  return (
    <>
      {hasFailed && (
        <p className="text-danger text-xs">
          We couldn&apos;t load the metric totals and stock costs.
        </p>
      )}
      {!occurrenceSummary.length && (
        <p className="text-sm text-stone-500 dark:text-stone-400">
          No habits logged for this {kind} yet.
        </p>
      )}
      {occurrenceSummary.map(
        ({ costByCurrency, count, habitId, iconPath, name, traitColor }) => {
          const totals = metricTotals[habitId];
          const costEntries = Object.entries(costByCurrency);
          const stockCosts = stockCostsByHabit[habitId];
          const hasDetails =
            totals ||
            costEntries.length > 0 ||
            (stockCosts && stockCosts.length > 0);

          return (
            <div key={habitId}>
              <div className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
                <img
                  alt={name}
                  className="h-4 w-4"
                  style={{ borderColor: traitColor }}
                  src={getPublicUrl(StorageBuckets.HABIT_ICONS, iconPath)}
                />
                <span>
                  {name}: {count}
                </span>
              </div>
              {hasDetails && (
                <div className="mt-0.5 ml-6 space-y-0.5">
                  {totals?.map(({ formattedTotal, name: metricName }) => {
                    return (
                      <p
                        key={metricName}
                        className="text-xs text-stone-400 dark:text-stone-500"
                      >
                        {metricName}: {formattedTotal}
                      </p>
                    );
                  })}
                  {costEntries.map(([currency, total]) => {
                    return (
                      <p
                        key={currency}
                        className="text-xs text-stone-400 dark:text-stone-500"
                      >
                        Cost:{' '}
                        {new Intl.NumberFormat(undefined, {
                          currency,
                          style: 'currency',
                        }).format(total)}
                      </p>
                    );
                  })}
                  {stockCosts?.map((entry) => {
                    const formatter = new Intl.NumberFormat(undefined, {
                      currency: entry.currency,
                      style: 'currency',
                    });

                    return (
                      <p
                        key={entry.name}
                        className="text-xs text-stone-400 dark:text-stone-500"
                      >
                        {entry.name}: {formatter.format(entry.totalCost)} (avg{' '}
                        {formatter.format(entry.avgCost)}/occurrence)
                      </p>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }
      )}
    </>
  );
};

export default CalendarPeriodSummaryList;
