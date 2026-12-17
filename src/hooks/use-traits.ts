import React from 'react';

import { collectTraits } from '@utils';

import useHabits from './use-habits';

const useTraits = () => {
  const habits = useHabits();

  return React.useMemo(() => {
    return collectTraits(Object.values(habits));
  }, [habits]);
};

export default useTraits;
