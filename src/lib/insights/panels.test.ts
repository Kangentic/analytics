import { describe, expect, test } from 'vitest';
import { INSIGHTS_APP_KEYS } from './apps';
import { DIMENSIONS } from './dimensions';
import { PANELS, resolveLayout } from './panels';

describe('PANELS', () => {
  test('shows every dimension once, at a size it may have', () => {
    for (const app of INSIGHTS_APP_KEYS) {
      const ids = PANELS[app].map(({ id }) => id);

      expect(new Set(ids).size, app).toBe(ids.length);
      expect(ids, app).toEqual(expect.arrayContaining(Object.keys(DIMENSIONS[app])));

      for (const { id, size, sizes } of PANELS[app]) {
        expect(sizes, `${app} ${id}`).toContain(size);
      }
    }
  });
});

describe('resolveLayout', () => {
  const defaults = resolveLayout('desktop');

  test('is the default order when nothing is saved', () => {
    expect(defaults.map(({ id }) => id)).toEqual(PANELS.desktop.map(({ id }) => id));
    expect(resolveLayout('desktop', null)).toEqual(defaults);
  });

  test('keeps a saved order, size and what was hidden', () => {
    const saved = [...defaults].reverse().map(panel => ({ ...panel, hidden: panel.id === 'chip' }));

    expect(resolveLayout('desktop', saved)).toEqual(saved);
  });

  test('drops what no longer exists, and a repeat', () => {
    const saved = [{ id: 'gone', size: 'half', hidden: false } as const, defaults[0], ...defaults];

    expect(resolveLayout('desktop', saved)).toEqual(defaults);
  });

  test('puts a new panel after its neighbor, wherever that was moved to', () => {
    const [first, second, ...rest] = defaults;
    const saved = [...rest, first];
    const layout = resolveLayout('desktop', saved).map(({ id }) => id);

    expect(layout.slice(-2)).toEqual([first.id, second.id]);
  });

  test('goes back to the default for a size a panel cannot have', () => {
    const saved = defaults.map(panel => ({ ...panel, size: 'third' as const }));
    const layout = resolveLayout('desktop', saved);

    expect(layout.find(({ id }) => id === 'sessions').size).toBe('full');
    expect(layout.find(({ id }) => id === 'agent').size).toBe('third');
  });
});
