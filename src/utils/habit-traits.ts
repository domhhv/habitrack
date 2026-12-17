import { BUILT_IN_TRAITS } from '@const';
import type { Habit } from '@models';

const HABIT_COLOR_PATTERN = /^#[0-9a-f]{6}$/;

export const normalizeHabitColor = (value: string) => {
  return `#${value.trim().replace(/^#/, '')}`.toLowerCase();
};

export const isHabitColor = (value: string) => {
  return HABIT_COLOR_PATTERN.test(value);
};

/**
 * The built-in traits followed by the user's own, each spelling once regardless of case.
 */
export const collectTraits = (habits: Pick<Habit, 'trait'>[]) => {
  const traitsByKey = new Map<string, string>();
  const ownTraits = habits
    .flatMap(({ trait }) => {
      return trait ? [trait] : [];
    })
    .sort((a, b) => {
      return a.localeCompare(b);
    });

  for (const trait of [
    ...BUILT_IN_TRAITS.map(({ name }) => {
      return name;
    }),
    ...ownTraits,
  ]) {
    const key = trait.toLowerCase();

    if (!traitsByKey.has(key)) {
      traitsByKey.set(key, trait);
    }
  }

  return [...traitsByKey.values()];
};

/**
 * Reuses the spelling of a known trait that differs only in case, so "good" groups with "Good".
 */
export const resolveTrait = (value: string, traits: string[]) => {
  const trait = value.trim();

  return (
    traits.find((known) => {
      return known.toLowerCase() === trait.toLowerCase();
    }) ?? trait
  );
};

export const getBuiltInTraitColor = (trait: string) => {
  return BUILT_IN_TRAITS.find(({ name }) => {
    return name.toLowerCase() === trait.trim().toLowerCase();
  })?.color;
};
