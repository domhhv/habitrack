import {
  cn,
  Label,
  Header,
  Select,
  ListBox,
  Tooltip,
  Checkbox,
  Separator,
  useOverlayState,
} from '@heroui/react';
import groupBy from 'lodash.groupby';
import React from 'react';

import { TraitChip } from '@components';
import { useUser, useHabits, useScreenWidth } from '@hooks';
import { StorageBuckets } from '@models';
import { getPublicUrl } from '@services';
import { useCalendarFilters, useCalendarFiltersChange } from '@stores';

const getTraitKey = (trait: string) => {
  return `trait:${trait}`;
};

const CalendarFilters = () => {
  const habits = useHabits();
  const filters = useCalendarFilters();
  const user = useUser();
  const { isDesktop } = useScreenWidth();
  const changeCalendarFilters = useCalendarFiltersChange();
  const habitsFilterSelectState = useOverlayState();
  const traitsFilterSelectState = useOverlayState();

  const habitIds = React.useMemo(() => {
    return Object.keys(habits);
  }, [habits]);

  const traits = React.useMemo(() => {
    return [
      ...new Set(
        Object.values(habits).flatMap(({ trait }) => {
          return trait ? [trait] : [];
        })
      ),
    ].sort((a, b) => {
      return a.localeCompare(b);
    });
  }, [habits]);

  const selectedHabitIds = React.useMemo(() => {
    return habitIds.filter((id) => {
      return !filters.hiddenHabitIds.includes(id);
    });
  }, [habitIds, filters.hiddenHabitIds]);

  const selectedTraits = React.useMemo(() => {
    return traits.filter((trait) => {
      return !filters.hiddenTraits.includes(trait);
    });
  }, [traits, filters.hiddenTraits]);

  const areAllHabitsSelected = selectedHabitIds.length === habitIds.length;
  const areAllTraitsSelected = selectedTraits.length === traits.length;

  const habitsByTrait = React.useMemo(() => {
    return groupBy(Object.values(habits), (habit) => {
      return habit.trait || 'No trait';
    });
  }, [habits]);

  const handleHabitsFilterChange = (value: React.Key[]) => {
    const values = value.map(String);

    changeCalendarFilters({
      ...filters,
      hiddenHabitIds: values.includes('toggle-all')
        ? areAllHabitsSelected
          ? habitIds
          : []
        : habitIds.filter((id) => {
            return !values.includes(id);
          }),
    });
  };

  const handleTraitsFilterChange = (value: React.Key[]) => {
    const values = value.map(String);

    changeCalendarFilters({
      ...filters,
      hiddenTraits: values.includes('toggle-all')
        ? areAllTraitsSelected
          ? traits
          : []
        : traits.filter((trait) => {
            return !values.includes(getTraitKey(trait));
          }),
    });
  };

  const isVisible = (isDesktop || filters.isShownOnMobile) && !!user;

  if (!Object.keys(habits).length) {
    return null;
  }

  return (
    <div
      className={cn(
        'hidden max-w-full flex-col items-stretch justify-end gap-2',
        isVisible && 'flex'
      )}
    >
      <Select
        fullWidth
        variant="secondary"
        value={selectedHabitIds}
        selectionMode="multiple"
        placeholder="Filter by habits"
        onChange={handleHabitsFilterChange}
        isOpen={habitsFilterSelectState.isOpen}
        onOpenChange={habitsFilterSelectState.setOpen}
      >
        <Label>Filter by habits</Label>
        <Select.Trigger>
          <Select.Value className="scrollbar-hide flex min-w-0 items-center gap-2 overflow-x-auto">
            {({ defaultChildren, isPlaceholder, state }) => {
              if (isPlaceholder || state.selectedItems.length === 0) {
                return defaultChildren;
              }

              const selectedItem = Object.values(habits).find((habit) => {
                return habit.id === state.selectedItems[0]?.key;
              });

              if (!selectedItem) {
                return defaultChildren;
              }

              return (
                <>
                  {state.selectedItems.map(({ key }) => {
                    if (typeof key !== 'string' || !habits[key]) {
                      return null;
                    }

                    const { iconPath, id, name } = habits[key];

                    return (
                      <Tooltip key={id} delay={0} closeDelay={0}>
                        <Tooltip.Trigger className="block h-4 w-4 shrink-0">
                          <img
                            className="h-4 w-4"
                            alt={`${name} icon`}
                            src={getPublicUrl(
                              StorageBuckets.HABIT_ICONS,
                              iconPath
                            )}
                          />
                        </Tooltip.Trigger>
                        <Tooltip.Content>{name}</Tooltip.Content>
                      </Tooltip>
                    );
                  })}
                </>
              );
            }}
          </Select.Value>
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            {!!Object.keys(habits).length && (
              <ListBox.Item
                id="toggle-all"
                className="mb-0.5"
                textValue="Toggle all"
              >
                <Checkbox
                  variant="secondary"
                  isSelected={areAllHabitsSelected}
                  isIndeterminate={
                    !areAllHabitsSelected && selectedHabitIds.length > 0
                  }
                >
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Label>
                      {areAllHabitsSelected ? 'Unselect' : 'Select'} all
                    </Label>
                  </Checkbox.Content>
                </Checkbox>
              </ListBox.Item>
            )}
            {Object.entries(habitsByTrait).map(
              ([traitName, traitHabits], index, array) => {
                if (!traitHabits?.length) {
                  return null;
                }

                return (
                  <React.Fragment key={traitName}>
                    <ListBox.Section>
                      <Header className="bg-background text-background-inverse shadow-small rounded-small sticky top-1 z-20 flex w-full rounded-3xl px-2 py-1.5 pl-4">
                        {traitName}
                      </Header>
                      {traitHabits.map((habit) => {
                        return (
                          <ListBox.Item
                            id={habit.id}
                            key={habit.id}
                            textValue={habit.name}
                          >
                            <div className="flex items-center gap-2">
                              <img
                                alt={habit.name}
                                className="h-4 w-4"
                                src={getPublicUrl(
                                  StorageBuckets.HABIT_ICONS,
                                  habit.iconPath
                                )}
                              />
                              <span className="truncate">{habit.name}</span>
                            </div>
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        );
                      })}
                    </ListBox.Section>
                    {index < array.length - 1 && <Separator />}
                  </React.Fragment>
                );
              }
            )}
          </ListBox>
        </Select.Popover>
      </Select>
      {traits.length > 0 && (
        <Select
          fullWidth
          variant="secondary"
          selectionMode="multiple"
          placeholder="Filter by traits"
          onChange={handleTraitsFilterChange}
          value={selectedTraits.map(getTraitKey)}
          isOpen={traitsFilterSelectState.isOpen}
          onOpenChange={traitsFilterSelectState.setOpen}
        >
          <Label>Filter by traits</Label>
          <Select.Trigger>
            <Select.Value className="scrollbar-hide flex min-w-0 items-center gap-1 overflow-x-auto">
              {({ defaultChildren, isPlaceholder, state }) => {
                if (isPlaceholder || state.selectedItems.length === 0) {
                  return defaultChildren;
                }

                return (
                  <>
                    {state.selectedItems.map(({ key, textValue }) => {
                      return (
                        <TraitChip key={key} variant="soft" trait={textValue} />
                      );
                    })}
                  </>
                );
              }}
            </Select.Value>
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {traits.length > 0 && (
                <ListBox.Item
                  id="toggle-all"
                  className="mb-0.5"
                  textValue="Toggle all"
                >
                  <Checkbox
                    variant="secondary"
                    isSelected={areAllTraitsSelected}
                    isIndeterminate={
                      !areAllTraitsSelected && selectedTraits.length > 0
                    }
                  >
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                      <Label>
                        {areAllTraitsSelected ? 'Unselect' : 'Select'} all
                      </Label>
                    </Checkbox.Content>
                  </Checkbox>
                </ListBox.Item>
              )}
              <ListBox.Section>
                <Header>Filter by traits</Header>
                {traits.map((trait) => {
                  return (
                    <ListBox.Item
                      key={trait}
                      textValue={trait}
                      id={getTraitKey(trait)}
                    >
                      {trait}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  );
                })}
              </ListBox.Section>
            </ListBox>
          </Select.Popover>
        </Select>
      )}
    </div>
  );
};

export default CalendarFilters;
