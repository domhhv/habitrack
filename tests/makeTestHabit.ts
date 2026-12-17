import type { Habit } from '@models';

const makeTestHabit = (override: Partial<Habit> = {}): Habit => {
  return {
    color: '#64748b',
    createdAt: new Date().toISOString(),
    description: 'Test Description',
    iconPath: 'https://i.ibb.co/vvgw7bx/habitrack-logo.png',
    id: crypto.randomUUID(),
    metricDefinitions: [],
    motivation: null,
    name: 'Test Habit',
    stocks: [],
    trait: 'Test Trait Name',
    updatedAt: null,
    userId: crypto.randomUUID(),
    ...override,
  };
};

export default makeTestHabit;
