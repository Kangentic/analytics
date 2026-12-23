'use client';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { InsightsApp } from '@/lib/insights/apps';
import {
  getPanelsById,
  type PanelPlacement,
  type PanelSize,
  resolveLayout,
} from '@/lib/insights/panels';
import styles from './LayoutEditor.module.css';
import { Icon, IconButton, Notice, Segments } from './pieces';
import { movePanel } from './useLayout';

const SIZE_NAMES: Record<PanelSize, { label: string; title: string }> = {
  third: { label: '1/3', title: 'A third of the row' },
  half: { label: '1/2', title: 'Half the row' },
  twoThirds: { label: '2/3', title: 'Two thirds of the row' },
  full: { label: 'Full', title: 'The whole row' },
};

/** How close to the top or bottom of the window a drag starts to scroll it. */
const SCROLL_EDGE = 72;

interface Drag {
  id: string;
  /** Where on the page it was picked up. */
  from: [x: number, y: number];
  /** The place on the page it was picked up from. The tile itself follows the pointer. */
  home: DOMRect;
  /** Where in the window the pointer is now. */
  at: [x: number, y: number];
  target: { id: string; isAfter: boolean } | null;
}

const isIn = ({ left, right, top, bottom }: DOMRect, x: number, y: number) =>
  x >= left && x <= right && y >= top && y <= bottom;

/**
 * The tile a drop at this point would land beside, and on which side of it. Nowhere, when that is
 * outside the grid or back where the drag began. In the gap between two tiles it stays as it was.
 */
function findTarget(grid: HTMLElement, drag: Drag, [x, y]: Drag['at']): Drag['target'] {
  if (
    isIn(drag.home, x + window.scrollX, y + window.scrollY) ||
    !isIn(grid.getBoundingClientRect(), x, y)
  ) {
    return null;
  }

  for (const element of grid.children as Iterable<HTMLElement>) {
    const { panel } = element.dataset;
    const box = element.getBoundingClientRect();

    if (panel && panel !== drag.id && isIn(box, x, y)) {
      // Tiles side by side are split down the middle, and one that fills its row across it.
      const fillsRow = box.width > grid.clientWidth - 24;

      return {
        id: panel,
        isAfter: fillsRow ? y > box.top + box.height / 2 : x > box.left + box.width / 2,
      };
    }
  }

  return drag.target;
}

const isSame = (first: PanelPlacement[], second: PanelPlacement[]) =>
  first.every(
    ({ id, size, hidden }, index) =>
      second[index].id === id && second[index].size === size && second[index].hidden === hidden,
  );

/**
 * The page with every panel drawn as a short tile at its real width, so that the whole of it can be
 * rearranged without scrolling past thousands of pixels of charts.
 */
export default function LayoutEditor({
  app,
  panels: initial,
  onSave,
  onClose,
}: {
  app: InsightsApp;
  panels: PanelPlacement[];
  onSave: (panels: PanelPlacement[] | null) => Promise<void>;
  onClose: () => void;
}) {
  const [panels, setPanels] = useState(initial);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef<string | null>(null);
  const definitions = getPanelsById(app);
  const shown = panels.filter(({ hidden }) => !hidden);
  const hidden = panels.filter(each => each.hidden);

  const change = (id: string, changes: Partial<PanelPlacement>) =>
    setPanels(all => all.map(each => (each.id === id ? { ...each, ...changes } : each)));

  const place = (id: string, targetId: string, isAfter: boolean) => {
    const next = movePanel(panels, id, targetId, isAfter);
    const visible = next.filter(each => !each.hidden);

    moved.current = id;
    setPanels(next);
    setSaid(
      `${definitions.get(id).title}, ${visible.findIndex(each => each.id === id) + 1} of ${visible.length}`,
    );
  };

  const step = (id: string, by: -1 | 1) => {
    const neighbor = shown[shown.findIndex(each => each.id === id) + by];

    if (neighbor) {
      place(id, neighbor.id, by === 1);
    }
  };

  // A tile moved in the page loses the keyboard's focus, which would end a run of arrow keys.
  useEffect(() => {
    if (panels && moved.current) {
      grid.current.querySelector<HTMLElement>(`[data-panel="${moved.current}"] button`)?.focus();
      moved.current = null;
    }
  }, [panels]);

  const isDragging = drag !== null;

  useEffect(() => {
    if (!isDragging) {
      return;
    }

    let frame = requestAnimationFrame(function scroll() {
      setDrag(current => {
        if (!current) {
          return current;
        }

        const [, y] = current.at;
        const by =
          y < SCROLL_EDGE ? y - SCROLL_EDGE : Math.max(0, y - window.innerHeight + SCROLL_EDGE);

        if (!by) {
          return current;
        }

        window.scrollBy(0, by / 6);

        return { ...current, target: findTarget(grid.current, current, current.at) };
      });
      frame = requestAnimationFrame(scroll);
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrag(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDragging]);

  const handlers = (id: string) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button === 0) {
        const box = event.currentTarget.closest('[data-panel]').getBoundingClientRect();

        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({
          id,
          from: [event.pageX, event.pageY],
          home: new DOMRect(
            box.left + window.scrollX,
            box.top + window.scrollY,
            box.width,
            box.height,
          ),
          at: [event.clientX, event.clientY],
          target: null,
        });
      }
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      if (drag?.id === id) {
        const at: Drag['at'] = [event.clientX, event.clientY];

        setDrag({ ...drag, at, target: findTarget(grid.current, drag, at) });
      }
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      // Where it was let go, not where the last move drew it: a quick release comes before that.
      const target = drag && findTarget(grid.current, drag, [event.clientX, event.clientY]);

      if (target) {
        place(id, target.id, target.isAfter);
      }

      setDrag(null);
    },
    onPointerCancel() {
      setDrag(null);
    },
  });

  const save = async () => {
    setIsSaving(true);
    setError(null);

    try {
      await onSave(isSame(panels, resolveLayout(app)) ? null : panels);
      onClose();
    } catch (failure) {
      setError((failure as Error).message);
      setIsSaving(false);
    }
  };

  return (
    <section className={styles.editor} aria-labelledby="layout-heading">
      <header>
        <div>
          <h1 id="layout-heading">Layout</h1>
          <p>Drag a panel by its dots, or focus it and use the arrow keys.</p>
        </div>
        <button type="button" onClick={() => setPanels(resolveLayout(app))}>
          Use the default
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" data-primary onClick={save} disabled={isSaving}>
          {isSaving ? 'Saving' : 'Save'}
        </button>
      </header>
      {error && <Notice>This was not saved. {error}</Notice>}
      <div className={styles.container}>
        <div ref={grid} className={styles.grid} data-dragging={isDragging || undefined}>
          {shown.map(({ id, size }) => {
            const { title, sizes } = definitions.get(id);
            const isDragged = drag?.id === id;
            const isTarget = drag?.target?.id === id;

            return (
              <div
                key={id}
                data-panel={id}
                data-size={size}
                data-dragged={isDragged || undefined}
                data-drop={isTarget ? (drag.target.isAfter ? 'after' : 'before') : undefined}
                style={
                  isDragged
                    ? {
                        translate: `${drag.at[0] + window.scrollX - drag.from[0]}px ${drag.at[1] + window.scrollY - drag.from[1]}px`,
                      }
                    : undefined
                }
              >
                <button
                  type="button"
                  className={styles.handle}
                  aria-label={`Move ${title}`}
                  onKeyDown={event => {
                    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[
                      event.key
                    ];

                    if (by) {
                      event.preventDefault();
                      step(id, by as -1 | 1);
                    }
                  }}
                  {...handlers(id)}
                >
                  <span className={styles.grip}>
                    <Icon name="grip" />
                  </span>
                  <span className={styles.title}>{title}</span>
                </button>
                <div className={styles.controls}>
                  <Segments
                    label={`Width of ${title}`}
                    options={sizes.map(value => ({ value, ...SIZE_NAMES[value] }))}
                    value={size}
                    onChange={value => change(id, { size: value })}
                  />
                  <IconButton
                    icon="eyeOff"
                    label={`Hide ${title}`}
                    onClick={() => change(id, { hidden: true })}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {hidden.length > 0 && (
        <div className={styles.hidden}>
          <h2>Hidden</h2>
          <ul>
            {hidden.map(({ id }) => (
              <li key={id}>
                <button type="button" onClick={() => change(id, { hidden: false })}>
                  <Icon name="eye" />
                  <span className="sr-only">Show</span> {definitions.get(id).title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </section>
  );
}
