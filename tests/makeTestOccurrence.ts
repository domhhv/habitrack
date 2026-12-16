import { now } from '@internationalized/date';

import { type Occurrence } from '@models';

const makeTestOccurrence = (override: Partial<Occurrence> = {}): Occurrence => {
  return {
    cost: null,
    createdAt: now('Europe/Madrid'),
    currency: null,
    habitId: crypto.randomUUID(),
    hasSpecificTime: true,
    id: crypto.randomUUID(),
    occurredAt: now('Europe/Madrid'),
    photoPaths: [],
    timeZone: 'Europe/Madrid',
    updatedAt: null,
    userId: crypto.randomUUID(),
    habit: {
      color: '#64748b',
      iconPath: 'default.png',
      name: 'Test Habit Name',
      trait: 'Test Trait Name',
      ...(override.habit || {}),
    },
    ...override,
  };
};

export default makeTestOccurrence;
