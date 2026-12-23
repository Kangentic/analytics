'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getClientAuthToken } from '@/lib/client';
import { DEFAULT_INSIGHTS_APP, isInsightsApp, LAST_INSIGHTS_APP_KEY } from '@/lib/insights/apps';
import { getItem } from '@/lib/storage';
import { Hydrated } from './components/Hydrated';
import { InsightsPage } from './InsightsPage';

/** The app opened last. The address stays as it is until something on the page changes. */
function LastApp() {
  const router = useRouter();
  const [isSignedIn] = useState(() => Boolean(getClientAuthToken()));
  // Picked once: another tab may open another app while this one is read.
  const [app] = useState(() => {
    const last = getItem(LAST_INSIGHTS_APP_KEY);

    return isInsightsApp(last) ? last : DEFAULT_INSIGHTS_APP;
  });

  useEffect(() => {
    // Without a token we already know nobody is signed in; skip the requests that would only fail.
    if (!isSignedIn) {
      router.replace('/login');
    }
  }, [isSignedIn, router]);

  return isSignedIn ? <InsightsPage app={app} /> : null;
}

export default function HomePage() {
  return (
    <Hydrated>
      <LastApp />
    </Hydrated>
  );
}
