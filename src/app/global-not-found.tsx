import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Page not found',
};

/**
 * The 404 for a URL no route answers. With several root layouts there is no single one to draw it in,
 * so it is a whole document. It stays plain: a root not-found.tsx would be sent with every page of the
 * app, along with whatever it imports.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body
        style={{
          colorScheme: 'light dark',
          display: 'grid',
          fontFamily: 'system-ui, sans-serif',
          margin: 0,
          minHeight: '100vh',
          placeContent: 'center',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '1.25rem', margin: 0 }}>Page not found</h1>
        <p>
          <a href={`${process.env.basePath || ''}/`}>Go to the dashboard</a>
        </p>
      </body>
    </html>
  );
}
