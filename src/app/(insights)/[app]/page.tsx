import type { Metadata } from 'next';
import { INSIGHTS_APP_KEYS, INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { Hydrated } from '../components/Hydrated';
import { InsightsPage } from '../InsightsPage';

type Props = { params: Promise<{ app: InsightsApp }> };

// The three views are the only ones, and hold no data, so each is built once as a static page.
export const dynamicParams = false;

export function generateStaticParams() {
  return INSIGHTS_APP_KEYS.map(app => ({ app }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: INSIGHTS_APPS[(await params).app].name };
}

export default async function ({ params }: Props) {
  const { app } = await params;

  return (
    <Hydrated>
      <InsightsPage app={app} />
    </Hydrated>
  );
}
