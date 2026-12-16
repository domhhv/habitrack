import { HABIT_FIELD_LIMITS } from '@const';
import type { FieldErrors } from '@models';

import getFormText from './get-form-text';
import { isHabitColor, normalizeHabitColor } from './habit-traits';

/**
 * Validation messages for the habit text fields in the form. A submitted name must not be blank.
 */
const getHabitFieldErrors = (formData: FormData) => {
  const fieldErrors: FieldErrors = {};

  if (formData.has('name') && !getFormText(formData, 'name')) {
    fieldErrors.name = 'Give the habit a name';
  }

  for (const [field, limit] of Object.entries(HABIT_FIELD_LIMITS)) {
    if (!fieldErrors[field] && getFormText(formData, field).length > limit) {
      fieldErrors[field] = `Keep it to ${limit} characters`;
    }
  }

  if (
    formData.has('color') &&
    !isHabitColor(normalizeHabitColor(getFormText(formData, 'color')))
  ) {
    fieldErrors.color = 'Enter a color as 6 hex digits, e.g. 64748b';
  }

  return fieldErrors;
};

export default getHabitFieldErrors;
