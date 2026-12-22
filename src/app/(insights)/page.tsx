'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getClientAuthToken } from '@/lib/client';
import { DEFAULT_INSIGHTS_APP, isInsightsApp, LAST_INSIGHTS_APP_KEY } from '@/lib/insights/apps';
import { getItem } from '@/lib/storage';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    // Without a token we already know nobody is signed in; skip a request that would only fail.
    if (!getClientAuthToken()) {
      router.replace('/login');
      return;
    }

    const lastApp = getItem(LAST_INSIGHTS_APP_KEY);

    router.replace(`/insights/${isInsightsApp(lastApp) ? lastApp : DEFAULT_INSIGHTS_APP}`);
  }, [router]);

  return null;
}
