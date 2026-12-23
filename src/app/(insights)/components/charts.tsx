'use client';
import { type KeyboardEvent, type ReactNode, useState } from 'react';
import type { InsightsMetricResponse } from '@/app/api/insights/schemas';
import type { InsightsUnit } from '@/lib/insights/periods';
import styles from './charts.module.css';
import { useWidth } from './data';
import { formatExact, formatTick, formatValue, nameBucket } from './format';

type MetricUnit = InsightsMetricResponse['unit'];
type Value = number | null;

const AXIS = 24;
const TOP = 12;
/** About as wide as a date on the axis gets. */
const LABEL = 48;
const SECONDS = [
  1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 43200, 86400,
  172800, 432000, 864000,
];

/** Three or four round numbers from zero up to at least the largest value. */
export function getTicks(max: number, unit: MetricUnit = 'count') {
  const aim = max / 4;
  let step: number;

  if (unit === 'seconds') {
    step = SECONDS.find(each => each >= aim) ?? SECONDS.at(-1);
  } else {
    const power = 10 ** Math.floor(Math.log10(aim || 1));

    step = [1, 2, 2.5, 5, 10].map(each => each * power).find(each => each >= aim);
    // Nobody counts half a person.
    step = unit === 'count' ? Math.max(1, Math.ceil(step)) : step;
  }

  const count = Math.max(1, Math.ceil(max / step));
  const ticks = Array.from({ length: count + 1 }, (_, index) => index * step);

  return unit === 'percent' && ticks.at(-1) > 100 && max <= 100 ? [0, 25, 50, 75, 100] : ticks;
}

/** Which buckets get a label: as many as fit, evenly spaced, always with the last one. */
export function getLabeled(count: number, width: number, labelWidth = 64) {
  const every = Math.max(1, Math.ceil(count / Math.max(1, Math.floor(width / labelWidth))));

  return Array.from({ length: count }, (_, index) => index).filter(
    index => (count - 1 - index) % every === 0,
  );
}

/** The stretches of a series between its gaps. An hour nobody was here has no average, not zero. */
function getRuns(values: Value[]) {
  const runs: [index: number, value: number][][] = [[]];

  values.forEach((value, index) => {
    if (value === null) {
      runs.push([]);
    } else {
      runs.at(-1).push([index, value]);
    }
  });

  return runs.filter(run => run.length);
}

interface FrameProps {
  label: string;
  height: number;
  max: number;
  unit?: MetricUnit;
  buckets: string[];
  bucketUnit: InsightsUnit;
  /** Lines start and end on the edges; columns sit in the middle of a band of their own. */
  isBanded?: boolean;
  readout: (index: number) => ReactNode;
  children: (scale: Scale) => ReactNode;
}

interface Scale {
  x: (index: number) => number;
  y: (value: number) => number;
  band: number;
  active: number | null;
}

/** What every chart over time shares: the axes, the crosshair, the arrow keys and the readout. */
function ChartFrame({
  label,
  height,
  max,
  unit,
  buckets,
  bucketUnit,
  isBanded,
  readout,
  children,
}: FrameProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [picked, setPicked] = useState<number | null>(null);

  const ticks = getTicks(max, unit);
  const names = ticks.map(tick => (tick === 0 ? '0' : formatValue(tick, unit ?? 'count')));
  const left = Math.max(...names.map(name => name.length)) * 7 + 10;
  const plot = Math.max(0, width - left);
  const last = buckets.length - 1;
  // A shorter range can arrive while a point near the end of a longer one is picked.
  const active = picked !== null && picked <= last ? picked : null;
  const band = plot / (isBanded ? buckets.length : Math.max(1, last));
  const x = (index: number) => left + band * (isBanded ? index + 0.5 : last ? index : 0.5);
  const y = (value: number) => TOP + (height - TOP) * (1 - value / (ticks.at(-1) || 1));
  const isRight = active !== null && x(active) > left + plot / 2;

  const pick = (clientX: number, target: HTMLElement) => {
    const at = (clientX - target.getBoundingClientRect().left - left) / band;

    setPicked(Math.min(last, Math.max(0, isBanded ? Math.floor(at) : Math.round(at))));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const to = {
      ArrowLeft: Math.max(0, (active ?? last + 1) - 1),
      ArrowRight: Math.min(last, (active ?? last - 1) + 1),
      Home: 0,
      End: last,
      Escape: null,
    }[event.key];

    if (to !== undefined) {
      event.preventDefault();
      setPicked(to);
    }
  };

  return (
    // A slider is the nearest thing to a chart read one step at a time with the arrow keys.
    <div
      ref={ref}
      className={styles.chart}
      style={{ height: height + AXIS }}
      role="slider"
      tabIndex={0}
      aria-label={`${label}. Use the arrow keys to read each point.`}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={active ?? last}
      aria-valuetext={nameBucket(buckets[active ?? last], bucketUnit)}
      onPointerMove={event => pick(event.clientX, event.currentTarget)}
      onPointerDown={event => pick(event.clientX, event.currentTarget)}
      onPointerLeave={() => setPicked(null)}
      onBlur={() => setPicked(null)}
      onKeyDown={onKeyDown}
    >
      {width > 0 && (
        <svg width={width} height={height + AXIS} aria-hidden="true">
          {ticks.map((tick, index) => (
            <g key={tick}>
              <line
                className={index ? styles.grid : styles.base}
                x1={left}
                x2={width}
                y1={Math.round(y(tick)) + 0.5}
                y2={Math.round(y(tick)) + 0.5}
              />
              <text className={styles.tick} x={left - 10} y={y(tick) + 4} textAnchor="end">
                {names[index]}
              </text>
            </g>
          ))}
          {getLabeled(buckets.length, plot).map(index => {
            // Centered on a narrow last column, a date would run on past the panel.
            const isAtEnd = index === last && (!isBanded || band < LABEL);

            return (
              <text
                key={buckets[index]}
                className={styles.tick}
                x={isAtEnd ? width : x(index)}
                y={height + AXIS - 4}
                textAnchor={isAtEnd ? 'end' : isBanded || index ? 'middle' : 'start'}
              >
                {formatTick(buckets[index], bucketUnit)}
              </text>
            );
          })}
          {active !== null && !isBanded && (
            <line className={styles.crosshair} x1={x(active)} x2={x(active)} y1={TOP} y2={height} />
          )}
          {children({ x, y, band, active })}
        </svg>
      )}
      {active !== null && width > 0 && (
        <div
          className={styles.readout}
          aria-live="polite"
          style={isRight ? { right: width - x(active) + 14 } : { left: x(active) + 14 }}
        >
          {readout(active)}
        </div>
      )}
    </div>
  );
}

export function TrendChart({
  label,
  unit,
  bucketUnit,
  buckets,
  values,
  earlier,
  earlierBuckets,
  isFilling,
}: {
  label: string;
  unit: MetricUnit;
  bucketUnit: InsightsUnit;
  buckets: string[];
  values: Value[];
  earlier: Value[];
  earlierBuckets: string[];
  isFilling: boolean;
}) {
  const height = 260;
  const last = buckets.length - 1;
  const max = Math.max(0, ...values.map(Number), ...earlier.map(Number));

  return (
    <ChartFrame
      label={label}
      height={height}
      max={max}
      unit={unit}
      buckets={buckets}
      bucketUnit={bucketUnit}
      readout={index => (
        <>
          <p className={styles.readoutTitle}>
            {nameBucket(buckets[index], bucketUnit)}
            {isFilling && index === last && ', so far'}
          </p>
          <p className={styles.readoutRow}>
            <i data-line style={{ background: 'var(--accent)' }} />
            <b>{formatValue(values[index], unit)}</b> {label}
          </p>
          {earlierBuckets[index] && (
            <p className={styles.readoutRow}>
              <i data-line style={{ background: 'var(--earlier)' }} />
              <b>{formatValue(earlier[index], unit)}</b>{' '}
              {nameBucket(earlierBuckets[index], bucketUnit)}
            </p>
          )}
        </>
      )}
    >
      {({ x, y, active }) => {
        const draw = (run: [number, number][]) =>
          run
            .map(
              ([index, value], at) =>
                `${at ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`,
            )
            .join('');
        const runs = getRuns(values);
        const end = runs.at(-1);
        // The last point is still moving, so the way to it is dashed: it is not a fall yet.
        const isOpen = isFilling && end?.length > 1 && end.at(-1)[0] === last;
        const solid = isOpen ? [...runs.slice(0, -1), end.slice(0, -1)] : runs;
        const point = active ?? (values[last] === null ? null : last);

        return (
          <>
            {getRuns(earlier).map(run => (
              <path key={run[0][0]} className={styles.earlier} d={draw(run)} />
            ))}
            {runs.map(run => (
              <path
                key={run[0][0]}
                className={styles.area}
                d={`${draw(run)}L${x(run.at(-1)[0]).toFixed(1)} ${height}L${x(run[0][0]).toFixed(1)} ${height}Z`}
              />
            ))}
            {solid.map(run => (
              <path key={run[0][0]} className={styles.line} d={draw(run)} />
            ))}
            {isOpen && <path className={styles.line} data-open d={draw(end.slice(-2))} />}
            {solid
              .filter(run => run.length === 1)
              .map(([[index, value]]) => (
                <circle key={index} className={styles.lone} cx={x(index)} cy={y(value)} r={2.5} />
              ))}
            {point !== null && values[point] !== null && (
              <circle className={styles.point} cx={x(point)} cy={y(values[point])} r={5} />
            )}
          </>
        );
      }}
    </ChartFrame>
  );
}

export interface ColumnSeries {
  label: string;
  color: string;
  values: number[];
}

/** Columns split into parts, the first series at the top of each. */
export function ColumnsChart({
  label,
  bucketUnit,
  buckets,
  series,
  total,
  note,
  legend,
  height = 230,
}: {
  label: string;
  bucketUnit: InsightsUnit;
  buckets: string[];
  series: ColumnSeries[];
  /** What a whole column is called, for the last line of the readout. */
  total: string;
  note: (index: number) => string | null;
  /** In place of a key to each series, when there are too many to name. */
  legend?: ReactNode;
  height?: number;
}) {
  const totals = buckets.map((_, index) =>
    series.reduce((sum, { values }) => sum + values[index], 0),
  );

  return (
    <>
      {legend ?? (
        <ul className={styles.legend}>
          {series.map(({ label: name, color }) => (
            <li key={name}>
              <i style={{ background: color }} />
              {name}
            </li>
          ))}
        </ul>
      )}
      <ChartFrame
        label={label}
        height={height}
        max={Math.max(0, ...totals)}
        buckets={buckets}
        bucketUnit={bucketUnit}
        isBanded
        readout={index => (
          <>
            <p className={styles.readoutTitle}>
              {nameBucket(buckets[index], bucketUnit)}
              {note(index)}
            </p>
            {getLargest(series, index).map(({ label: name, color, values }) => (
              <p key={name} className={styles.readoutRow}>
                <i style={{ background: color }} />
                <b>{formatExact(values[index])}</b> {name}
              </p>
            ))}
            <p className={styles.readoutRow} data-total>
              <i />
              <b>{formatExact(totals[index])}</b> {total}
            </p>
          </>
        )}
      >
        {({ x, y, band, active }) => {
          const width = Math.max(2, Math.min(24, Math.floor(band * 0.72)));

          return buckets.map((bucket, index) => {
            let from = totals[index];
            const parts = series.filter(({ values }) => values[index]);

            return (
              <g
                key={bucket}
                className={styles.column}
                data-dim={active !== null && active !== index}
              >
                {parts.map(({ label: name, color, values }, at) => {
                  const top = y(from);
                  from -= values[index];
                  const tall = y(from) - top;
                  // The gap comes out of the part itself, so the column's height stays honest.
                  const gap = at < parts.length - 1 && tall > 4 ? 2 : 0;
                  const box = {
                    x: x(index) - width / 2,
                    width,
                    y: top,
                    height: Math.max(1, tall - gap),
                  };

                  return at ? (
                    <rect key={name} fill={color} {...box} />
                  ) : (
                    <path
                      key={name}
                      fill={color}
                      d={roundTop(box, Math.min(3, width / 2, box.height))}
                    />
                  );
                })}
              </g>
            );
          });
        }}
      </ChartFrame>
    </>
  );
}

const READ_AT_ONCE = 7;

/** The parts of one column worth naming, still in the order they are stacked. */
function getLargest(series: ColumnSeries[], index: number): ColumnSeries[] {
  const parts = series.filter(({ values }) => values[index]);
  const smallest = parts.map(({ values }) => values[index]).sort((a, b) => b - a)[READ_AT_ONCE - 1];

  return parts.filter(({ values }) => values[index] >= (smallest ?? 0)).slice(0, READ_AT_ONCE);
}

function roundTop(
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
  radius: number,
) {
  return `M${x} ${y + height}V${y + radius}q0 ${-radius} ${radius} ${-radius}h${width - 2 * radius}q${radius} 0 ${radius} ${radius}V${y + height}Z`;
}

/** The same numbers as a chart, to read or copy. */
export function ChartTable({
  heading,
  columns,
  rows,
}: {
  heading: string;
  columns: string[];
  rows: { name: string; values: string[] }[];
}) {
  return (
    <div className={styles.table} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">{heading}</th>
            {columns.map(column => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, values }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {values.map((value, index) => (
                <td key={columns[index]}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
