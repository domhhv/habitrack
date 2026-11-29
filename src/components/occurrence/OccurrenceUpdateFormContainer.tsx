import React from 'react';
import { href, useSubmit } from 'react-router';

import {
  useHabits,
  useCalendarData,
  useOccurrenceToEdit,
  useOccurrenceDetails,
  useOccurrenceFetcher,
} from '@hooks';
import type {
  Occurrence,
  OccurrenceFormValues,
  OccurrenceSubmission,
  OccurrenceDetailsById,
  OccurrenceWithDetails,
} from '@models';
import { useOccurrenceDrawerActions } from '@stores';

import OccurrenceFormView from './OccurrenceFormView';

const withDetails = (
  occurrence: Occurrence | undefined,
  detailsById: OccurrenceDetailsById
): OccurrenceWithDetails | undefined => {
  return (
    occurrence && {
      ...occurrence,
      metricValues: detailsById[occurrence.id]?.metricValues ?? [],
      stockUsages: detailsById[occurrence.id]?.stockUsages ?? [],
    }
  );
};

const OccurrenceUpdateFormContainer = () => {
  const { closeOccurrenceDrawer } = useOccurrenceDrawerActions();
  const liveOccurrence = useOccurrenceToEdit();
  const { detailsById, hasFailed } = useOccurrenceDetails();
  const [occurrenceToEdit, setOccurrenceToEdit] = React.useState(() => {
    return withDetails(liveOccurrence, detailsById);
  });
  const habits = useHabits();
  const { notesByOccurrenceId: notes } = useCalendarData();
  const { isSaving, save } = useOccurrenceFetcher(closeOccurrenceDrawer);
  const submit = useSubmit();

  if (liveOccurrence && liveOccurrence.id !== occurrenceToEdit?.id) {
    setOccurrenceToEdit(withDetails(liveOccurrence, detailsById));
  }

  const occurrenceNote = React.useMemo(() => {
    return notes[occurrenceToEdit?.id || ''];
  }, [notes, occurrenceToEdit]);

  const handleSubmit = (values: OccurrenceFormValues) => {
    if (!occurrenceToEdit) {
      return;
    }

    void save(values, {
      intent: 'update',
      noteId: occurrenceNote?.id ?? null,
      occurrenceId: occurrenceToEdit.id,
    });
  };

  const handlePhotoDelete = (photoPath: string) => {
    if (!occurrenceToEdit) {
      return;
    }

    void submit(
      {
        intent: 'remove-photo',
        occurrenceId: occurrenceToEdit.id,
        photoPath,
      } satisfies OccurrenceSubmission,
      {
        action: href('/resources/occurrences'),
        encType: 'application/json',
        fetcherKey: `remove-photo-${photoPath}`,
        method: 'post',
        navigate: false,
      }
    );
  };

  if (hasFailed) {
    return (
      <p className="text-danger text-sm">
        We couldn&apos;t load this entry&apos;s metrics and stock usage. Please
        reload the page to edit it.
      </p>
    );
  }

  if (!occurrenceToEdit) {
    return null;
  }

  return (
    <OccurrenceFormView
      habits={habits}
      isSaving={isSaving}
      onSubmit={handleSubmit}
      onClose={closeOccurrenceDrawer}
      occurrenceNote={occurrenceNote}
      onPhotoDelete={handlePhotoDelete}
      occurrenceToEdit={occurrenceToEdit}
      photoPaths={liveOccurrence?.photoPaths ?? null}
    />
  );
};

export default OccurrenceUpdateFormContainer;
