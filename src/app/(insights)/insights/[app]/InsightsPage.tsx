'use client';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';

export function InsightsPage({ app }: { app: InsightsApp }) {
  const searchParams = useSearchParams();
  const { data } = useQuery({ queryKey: [app, searchParams.toString()], queryFn: () => app });

  return (
    <main>
      <h1>{INSIGHTS_APPS[app].name}</h1>
      <p>{data}</p>
    </main>
  );
}
