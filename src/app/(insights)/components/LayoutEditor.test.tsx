import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type PanelPlacement, resolveLayout } from '@/lib/insights/panels';
import LayoutEditor from './LayoutEditor';
import { movePanel } from './useLayout';

const defaults = resolveLayout('desktop');

function open(panels = defaults) {
  const onSave = vi.fn(async (_panels: PanelPlacement[] | null) => {});
  const onClose = vi.fn();

  render(<LayoutEditor app="desktop" panels={panels} onSave={onSave} onClose={onClose} />);

  return { onSave, onClose };
}

const handles = () => screen.getAllByRole('button', { name: /^Move / });
const order = () => handles().map(handle => handle.getAttribute('aria-label').slice(5));

beforeEach(() => {
  // jsdom lays nothing out and captures no pointer.
  Element.prototype.setPointerCapture = () => {};
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('arrow keys move a panel, keep it in focus and say where it went', () => {
  open();
  const [first, second] = order();

  handles()[0].focus();
  fireEvent.keyDown(handles()[0], { key: 'ArrowRight' });

  expect(order().slice(0, 2)).toEqual([second, first]);
  expect(document.activeElement).toBe(handles()[1]);
  expect(screen.getByText(`${first}, 2 of ${defaults.length}`)).toBeDefined();

  fireEvent.keyDown(handles()[1], { key: 'ArrowLeft' });
  expect(order().slice(0, 2)).toEqual([first, second]);

  // Already first: there is nowhere to go.
  fireEvent.keyDown(handles()[0], { key: 'ArrowLeft' });
  expect(order()[0]).toBe(first);
});

/** Puts the tiles side by side, 90 wide with gaps of 10, in one row from 200 to 260. */
function layOut() {
  const tiles = [...document.querySelectorAll<HTMLElement>('[data-panel]')];
  const [{ parentElement: grid }] = tiles;

  Object.defineProperty(grid, 'clientWidth', { value: 1200 });
  grid.getBoundingClientRect = () => new DOMRect(0, 200, 1200, 60);
  tiles.forEach((tile, index) => {
    tile.getBoundingClientRect = () => new DOMRect(index * 100, 200, 90, 60);
  });

  return tiles;
}

test('a drop lands on the side of the panel where it was let go', () => {
  open();
  const [first, second, third] = order();
  const tiles = layOut();

  fireEvent.pointerDown(handles()[0], { button: 0, clientX: 10, clientY: 210 });
  fireEvent.pointerMove(handles()[0], { clientX: 280, clientY: 210 });
  expect(tiles[2].dataset.drop).toBe('after');
  // Let go a little further back than the last move, on the near half of the same tile.
  fireEvent.pointerUp(handles()[0], { clientX: 210, clientY: 210 });

  expect(order().slice(0, 3)).toEqual([second, first, third]);
});

test.each([
  ['back where it came from', 20, 210],
  ['outside the grid', 210, 500],
])('a drop %s changes nothing', (_name, clientX, clientY) => {
  open();
  const before = order();
  const tiles = layOut();

  fireEvent.pointerDown(handles()[0], { button: 0, clientX: 10, clientY: 210 });
  fireEvent.pointerMove(handles()[0], { clientX: 280, clientY: 210 });
  expect(tiles[2].dataset.drop).toBe('after');
  fireEvent.pointerMove(handles()[0], { clientX, clientY });
  expect(document.querySelector('[data-drop]')).toBeNull();
  fireEvent.pointerUp(handles()[0], { clientX, clientY });

  expect(order()).toEqual(before);
});

test('a drop in the gap between two panels lands where the last one showed', () => {
  open();
  const [first, second, third] = order();
  layOut();

  fireEvent.pointerDown(handles()[0], { button: 0, clientX: 10, clientY: 210 });
  fireEvent.pointerMove(handles()[0], { clientX: 280, clientY: 210 });
  fireEvent.pointerUp(handles()[0], { clientX: 295, clientY: 210 });

  expect(order().slice(0, 3)).toEqual([second, third, first]);
});

test('hides, resizes and saves, and only what the page needs', async () => {
  const { onSave, onClose } = open();

  fireEvent.click(screen.getByRole('button', { name: 'Hide Chips' }));
  expect(order()).not.toContain('Chips');
  fireEvent.click(screen.getByRole('button', { name: 'Hide Agents' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show Agents' }));
  expect(order()).toContain('Agents');

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());

  const [[saved]] = onSave.mock.calls;
  expect(saved.filter(({ hidden }) => hidden).map(({ id }) => id)).toEqual(['chip']);
});

test('saving the default stores nothing, so later defaults still apply', async () => {
  const { onSave } = open([...defaults].reverse());

  fireEvent.click(screen.getByRole('button', { name: 'Use the default' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
});

test('a save that fails says so and keeps the changes', async () => {
  const { onSave, onClose } = open();
  onSave.mockRejectedValue(new Error('The database is away.'));

  fireEvent.click(screen.getByRole('button', { name: 'Hide Chips' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await screen.findByText(/The database is away/);
  expect(onClose).not.toHaveBeenCalled();
  expect(order()).not.toContain('Chips');
});

test('movePanel leaves the list alone when there is nothing to move to', () => {
  expect(movePanel(defaults, 'chip', 'gone', true)).toBe(defaults);
});
