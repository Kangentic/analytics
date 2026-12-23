'use client';
import { useQuery } from '@tanstack/react-query';
import { memo, useState } from 'react';
import type { InsightsBreakdownPageResponse } from '@/app/api/insights/schemas';
import { ISO_COUNTRIES, MAP_FILE } from '@/lib/constants';
import { useInsightsContext } from './context';
import { useInsights } from './data';
import { formatExact } from './format';
import { Loaded } from './Panel';
import styles from './WorldMap.module.css';

type Point = [longitude: number, latitude: number];

interface Country {
  id: string;
  properties: { name: string };
  geometry: { type: string; coordinates: Point[][] | Point[][][] };
}

const WIDTH = 960;
const SCALE = WIDTH / 5.42;
const NORTH = 1.31;
const HEIGHT = 440;

/** The Equal Earth projection: a country's area on the map matches its area on the ground. */
export function project([longitude, latitude]: Point): Point {
  const angle = Math.asin((Math.sqrt(3) / 2) * Math.sin((latitude * Math.PI) / 180));
  const square = angle * angle;
  const sixth = square * square * square;
  const x =
    ((longitude * Math.PI) / 180) *
    (Math.cos(angle) /
      ((Math.sqrt(3) / 2) *
        (1.340264 - 3 * 0.081106 * square + sixth * (7 * 0.000893 + 9 * 0.003796 * square))));
  const y = angle * (1.340264 - 0.081106 * square + sixth * (0.000893 + 0.003796 * square));

  return [WIDTH / 2 + x * SCALE, (NORTH - y) * SCALE];
}

function outline({ type, coordinates }: Country['geometry']) {
  const polygons = (type === 'Polygon' ? [coordinates] : coordinates) as Point[][][];

  return polygons
    .flatMap(rings =>
      rings.map(
        ring =>
          `M${ring
            .map(point =>
              project(point)
                .map(value => value.toFixed(1))
                .join(' '),
            )
            .join('L')}Z`,
      ),
    )
    .join('');
}

interface Shape {
  code: string;
  name: string;
  path: string;
}

async function readShapes(): Promise<Shape[]> {
  const response = await fetch(`${process.env.basePath || ''}${MAP_FILE}`);

  if (!response.ok) {
    throw new Error('The map did not load.');
  }

  const { features }: { features: Country[] } = await response.json();

  return features
    .filter(({ id }) => id !== 'ATA')
    .map(({ id, properties, geometry }) => ({
      code: ISO_COUNTRIES[id],
      name: properties.name,
      path: outline(geometry),
    }));
}

/** One of five steps, by powers rather than evenly: one large country would hide all the others. */
export function getStep(users: number, most: number) {
  return Math.min(5, Math.max(1, 5 - Math.floor((Math.log(users) / Math.log(most + 1)) * 5)));
}

export default function WorldMap() {
  const { app, query, people, view, toggleFilter } = useInsightsContext();
  const shapes = useQuery({ queryKey: ['world'], queryFn: readShapes, staleTime: Infinity });
  const breakdown = useInsights<InsightsBreakdownPageResponse>(app, 'breakdown', {
    ...query,
    dimension: 'country',
    limit: '500',
  });
  const [active, setActive] = useState<{ code: string; name: string } | null>(null);
  // Either can fail, and trying again must ask for the one that did.
  const { error, isError, refetch } = shapes.isError ? shapes : breakdown;

  return (
    <Loaded
      query={{
        data: shapes.data && breakdown.data,
        error,
        isError,
        isPlaceholderData: breakdown.isPlaceholderData,
        refetch,
      }}
    >
      {({ rows }) => {
        const users = new Map(rows.map(row => [row.value, row]));
        const most = Math.max(1, ...rows.map(row => row.users));
        const row = active && users.get(active.code);

        return (
          <figure className={styles.map}>
            {/* The list this map replaces is its table: the same countries, for a keyboard too. */}
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              onPointerOver={event => {
                const { code, name } = (event.target as SVGElement).dataset;
                setActive(name ? { code, name } : null);
              }}
              onPointerLeave={() => setActive(null)}
              onClick={event => {
                const { code } = (event.target as SVGElement).dataset;

                if (users.has(code)) {
                  toggleFilter('country', code);
                }
              }}
            >
              <title>{`${people} by country`}</title>
              <Shapes
                shapes={shapes.data}
                steps={Object.fromEntries(
                  rows.map(({ value, users: count }) => [value ?? '', getStep(count, most)]),
                )}
                picked={view.filters.country}
              />
            </svg>
            <figcaption>
              {active ? (
                <span>
                  <b>{formatExact(row?.users ?? 0)}</b> {row?.label ?? active.name}
                </span>
              ) : (
                <span className={styles.scale}>
                  Fewer
                  {[5, 4, 3, 2, 1].map(step => (
                    <i key={step} data-step={step} />
                  ))}
                  More
                </span>
              )}
            </figcaption>
          </figure>
        );
      }}
    </Loaded>
  );
}

/** Apart, so that moving over the map redraws its caption and not 176 countries. */
const Shapes = memo(
  function Shapes({
    shapes,
    steps,
    picked,
  }: {
    shapes: Shape[];
    steps: Record<string, number>;
    picked?: string;
  }) {
    return shapes.map(({ code, name, path }) => (
      <path
        key={name}
        d={path}
        data-code={code}
        data-name={name}
        data-step={steps[code]}
        data-picked={code === picked || undefined}
      />
    ));
  },
  (before, after) =>
    before.shapes === after.shapes &&
    before.picked === after.picked &&
    JSON.stringify(before.steps) === JSON.stringify(after.steps),
);
