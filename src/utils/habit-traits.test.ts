import { it, expect, describe } from 'vitest';

import { BUILT_IN_TRAITS, HABIT_PICKER_COLORS } from '@const';

import {
  isHabitColor,
  resolveTrait,
  collectTraits,
  normalizeHabitColor,
  getBuiltInTraitColor,
} from './habit-traits';

const getLuminance = (hex: string) => {
  const [red, green, blue] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;

    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

describe('habit traits', () => {
  it('lists the built-in traits first and each spelling once', () => {
    expect(
      collectTraits([
        { trait: 'Sleep' },
        { trait: 'good' },
        { trait: null },
        { trait: 'Diet' },
        { trait: 'Sleep' },
      ])
    ).toEqual(['Good', 'Neutral', 'Bad', 'Diet', 'Sleep']);
  });

  it('reuses the spelling of a known trait', () => {
    expect(resolveTrait('  bad ', ['Good', 'Bad'])).toBe('Bad');
    expect(resolveTrait(' Focus ', ['Good', 'Bad'])).toBe('Focus');
  });

  it('gives the built-in traits their colors', () => {
    expect(getBuiltInTraitColor(' GOOD ')).toBe(BUILT_IN_TRAITS[0].color);
    expect(getBuiltInTraitColor('Focus')).toBeUndefined();
  });

  it('normalizes and checks hex colors', () => {
    expect(normalizeHabitColor(' DC2626 ')).toBe('#dc2626');
    expect(isHabitColor('#dc2626')).toBe(true);
    expect(isHabitColor('#dc26')).toBe(false);
    expect(isHabitColor('red')).toBe(false);
  });

  it.each(HABIT_PICKER_COLORS)(
    'keeps %s readable on white and on black',
    (color) => {
      const luminance = getLuminance(color);

      expect(1.05 / (luminance + 0.05)).toBeGreaterThanOrEqual(3);
      expect((luminance + 0.05) / 0.05).toBeGreaterThanOrEqual(3);
    }
  );
});
