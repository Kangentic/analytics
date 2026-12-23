'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getClientAuthToken } from '@/lib/client';
import { DEFAULT_INSIGHTS_APP, isInsightsApp, LAST_INSIGHTS_APP_KEY } from '@/lib/insights/apps';
import { getItem } from '@/lib/storage';
import { Hydrated } from './components/Hydrated';
import { InsightsPage } from './InsightsPage';

/**
 * The app opened last, unless this place in the history is one that already showed an app: opening
 * another makes that one the last, and Back would then draw it here again. A filter puts the app in
 * the address, and an address that says nothing has it kept beside it, in the history entry.
 */
function getApp() {
  const { location, history } = window;
  const named = location.pathname.slice((process.env.basePath || '').length + 1);

  return (
    [named, history.state?.insightsApp, getItem(LAST_INSIGHTS_APP_KEY)].find(isInsightsApp) ??
    DEFAULT_INSIGHTS_APP
  );
}

/** The app opened last. The address stays as it is until something on the page changes. */
function LastApp() {
  const router = useRouter();
  const [isSignedIn] = useState(() => Boolean(getClientAuthToken()));
  // Picked once: another tab may open another app while this one is read.
  const [app] = useState(getApp);

  useEffect(() => {
    // Without a token we already know nobody is signed in; skip the requests that would only fail.
    if (!isSignedIn) {
      router.replace('/login');
      return;
    }

    // With what is there: the router keeps its own part of the page in the same place.
    const keepApp = () =>
      window.history.replaceState({ ...window.history.state, insightsApp: app }, '');

    keepApp();
    // A link within the page, such as the one to who is active now, makes an entry with nothing in it.
    window.addEventListener('hashchange', keepApp);

    return () => window.removeEventListener('hashchange', keepApp);
  }, [app, isSignedIn, router]);

  return isSignedIn ? <InsightsPage app={app} /> : null;
}

export default function HomePage() {
  return (
    <Hydrated>
      <LastApp />
    </Hydrated>
  );
}
