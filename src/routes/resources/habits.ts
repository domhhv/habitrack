import { data } from 'react-router';

import { StorageBuckets, type TypedSupabaseClient } from '@models';
import { deleteFile, createHabit, uploadHabitIcon } from '@services';
import {
  noop,
  runAction,
  getFormText,
  userContext,
  supabaseContext,
  assertValidFields,
  normalizeHabitColor,
  getHabitFieldErrors,
} from '@utils';

import type { Route } from './+types/habits';

const NAME_FIELD = 'habit-name';

const addHabit = async (
  supabase: TypedSupabaseClient,
  formData: FormData,
  userId: string
) => {
  const name = getFormText(formData, NAME_FIELD);
  formData.set(NAME_FIELD, name);
  assertValidFields(getHabitFieldErrors(formData, NAME_FIELD));

  const icon = formData.get('icon');
  const iconPath =
    icon instanceof File && icon.size > 0
      ? await uploadHabitIcon(supabase, userId, icon)
      : '';

  try {
    await createHabit(supabase, {
      color: normalizeHabitColor(getFormText(formData, 'color')),
      description: getFormText(formData, 'description'),
      iconPath,
      name,
      trait: getFormText(formData, 'trait') || null,
    });
  } catch (error) {
    if (iconPath) {
      await deleteFile(supabase, StorageBuckets.HABIT_ICONS, iconPath).catch(
        noop
      );
    }

    throw error;
  }
};

export const action = async ({ context, request }: Route.ActionArgs) => {
  const supabase = context.get(supabaseContext);
  const user = context.get(userContext);

  if (!user) {
    return data(
      { error: 'Please log in to your account first', ok: false as const },
      { status: 401 }
    );
  }

  const formData = await request.formData();

  switch (formData.get('intent')) {
    case 'create-habit':
      return runAction(addHabit(supabase, formData, user.id), 'add_habit');

    default:
      return data(
        { error: 'Unsupported habits request', ok: false as const },
        { status: 400 }
      );
  }
};
