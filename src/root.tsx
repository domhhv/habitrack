import { isRouteErrorResponse } from 'react-router';
import { Meta, Links, Outlet, Scripts, ScrollRestoration } from 'react-router';

import { GlobalProgressBar } from '@components';
import { initializeTheme, rememberTimeZone } from '@utils';

import type { Route } from './+types/root';
import './index.css';
import Providers from './Providers';

/**
 * Vercel function settings, read at build time by the `@vercel/react-router` preset. Every route
 * inherits them from the root.
 */
export const config = { maxDuration: 30 };

export const links: Route.LinksFunction = () => {
  const manifest = { href: '/site.webmanifest', rel: 'manifest' };

  if (APP_ENV !== 'production') {
    return [
      { href: `/favicons/${APP_ENV}.png`, rel: 'icon', type: 'image/png' },
      manifest,
    ];
  }

  return [
    { href: '/favicon.ico', rel: 'icon' },
    {
      href: '/favicon-32x32.png',
      rel: 'icon',
      sizes: '32x32',
      type: 'image/png',
    },
    {
      href: '/favicon-16x16.png',
      rel: 'icon',
      sizes: '16x16',
      type: 'image/png',
    },
    { href: '/apple-touch-icon.png', rel: 'apple-touch-icon' },
    manifest,
  ];
};

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error)) {
    return (
      <>
        <h1>
          {error.status} {error.statusText}
        </h1>
        <p>{error.data}</p>
      </>
    );
  }

  if (error instanceof Error) {
    return (
      <div>
        <h1>Error</h1>
        <p>{error.message}</p>
        <p>The stack trace is:</p>
        <pre>{error.stack}</pre>
      </div>
    );
  }

  return <h1>Unknown Error</h1>;
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(${initializeTheme.toString()})()`,
          }}
        />
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(${rememberTimeZone.toString()})()`,
          }}
        />
        <title>Habitrack</title>
        <Meta />
        <Links />
      </head>
      <body>
        <Providers>
          {children}
          <ScrollRestoration />
          <Scripts />
        </Providers>
      </body>
    </html>
  );
}

export default function Root() {
  return (
    <>
      <GlobalProgressBar />
      <Outlet />
    </>
  );
}
