import React from 'react';
import type { RouterContextProvider } from 'react-router';

import { NotesList } from '@components';
import { ErrorFallbackPage } from '@pages';
import { listNotesPage } from '@services';
import {
  noop,
  streamData,
  userContext,
  supabaseContext,
  parseNotesCursor,
  encodeNotesCursor,
} from '@utils';

import type { Route } from './+types/NotesPage';

const NOTES_PAGE_SIZE = 20;

const loadNotesPage = async (
  context: Readonly<RouterContextProvider>,
  request: Request
) => {
  const user = context.get(userContext);

  if (!user) {
    return { nextCursor: null, notes: [] };
  }

  const { nextCursor, notes } = await listNotesPage(
    context.get(supabaseContext),
    {
      before: parseNotesCursor(new URL(request.url).searchParams.get('before')),
      limit: NOTES_PAGE_SIZE,
      signal: request.signal,
      userId: user.id,
    }
  );

  return { nextCursor: nextCursor && encodeNotesCursor(nextCursor), notes };
};

/**
 * The page of notes is a promise, so a document request isn't held up by it. The first page and
 * the later pages the list loads with fetchers (`?before=<cursor>`) share this shape.
 */
export const loader = ({ context, request }: Route.LoaderArgs) => {
  const page = loadNotesPage(context, request);

  page.catch(noop);

  return { page };
};

/**
 * Starts the server load without waiting for it, so the page opens at once and the notes stream
 * into it.
 */
export const clientLoader = ({ serverLoader }: Route.ClientLoaderArgs) => {
  return {
    page: streamData(
      serverLoader().then((data) => {
        return data.page;
      })
    ),
  };
};

export const ErrorBoundary = ({ error }: Route.ErrorBoundaryProps) => {
  return (
    <ErrorFallbackPage
      error={error instanceof Error ? error : null}
      title="We couldn't load your notes. Please try reloading the page."
    />
  );
};

const NotesPage = ({ loaderData }: Route.ComponentProps) => {
  return (
    <div className="mx-auto w-7xl max-w-full">
      <title>My Notes | Habitrack</title>
      <div className="mt-8 h-[calc(100vh-96px)]">
        <h1 className="text-center text-3xl font-bold text-gray-800 dark:text-gray-300">
          Your Notes
        </h1>
        <NotesList page={loaderData.page} />
      </div>
    </div>
  );
};

export default NotesPage;
