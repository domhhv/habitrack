import { HABIT_FIELD_LIMITS } from '@const';
import type { FieldErrors } from '@models';

import getFormText from './get-form-text';
import { isHabitColor, normalizeHabitColor } from './habit-traits';

/**
 * Validation messages for the habit text fields in the form, keyed by field name. A submitted name
 * must not be blank. Pass `nameField` when the form posts the name under another field.
 */
const getHabitFieldErrors = (formData: FormData, nameField = 'name') => {
  const fieldErrors: FieldErrors = {};

  if (formData.has(nameField) && !getFormText(formData, nameField)) {
    fieldErrors[nameField] = 'Give the habit a name';
  }

  for (const [key, limit] of Object.entries(HABIT_FIELD_LIMITS)) {
    const field = key === 'name' ? nameField : key;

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
