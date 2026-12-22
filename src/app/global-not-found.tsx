import type { Metadata } from 'next';
import { themeScript } from './(insights)/theme';
import './(insights)/insights.css';

export const metadata: Metadata = {
  title: 'Page not found',
};

/**
 * The 404 for a URL no route answers. With several root layouts there is no single one to draw it in,
 * so it is a whole document, in the dashboard's colors. It stays plain: a root not-found.tsx would be
 * sent with every page of the app, along with whatever it imports.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script>{themeScript}</script>
      </head>
      <body
        style={{
          display: 'grid',
          fontFamily: 'system-ui, sans-serif',
          gap: 8,
          minHeight: '100vh',
          placeContent: 'center',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '1.25rem' }}>Page not found</h1>
        <p>
          <a href={`${process.env.basePath || ''}/`} style={{ color: 'var(--accent-ink)' }}>
            Go to the dashboard
          </a>
        </p>
      </body>
    </html>
  );
}
