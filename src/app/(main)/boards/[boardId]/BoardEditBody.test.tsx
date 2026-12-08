import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import type { BoardParameters } from '@/lib/types';
import { render } from '@/test/render';

const state = vi.hoisted(() => ({
  parameters: {} as BoardParameters,
  layoutGetter: null as null | (() => { rows: unknown[] } | null),
}));

vi.mock('@/components/hooks', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/hooks')>()),
  useBoard: () => ({
    board: { id: 'board', type: 'mixed', parameters: state.parameters },
    updateBoard: vi.fn(),
    registerLayoutGetter: (getter: () => { rows: unknown[] } | null) => {
      state.layoutGetter = getter;
    },
  }),
}));

vi.mock('react-resizable-panels', () => ({
  Group: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Panel: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Separator: () => null,
}));

vi.mock('./BoardEditRow', () => ({
  BoardEditRow: () => null,
}));

import { BoardEditBody } from './BoardEditBody';

// The editor has no control for sections yet, so a save must carry each row's section through.
test("keeps each row's section when the editor saves its layout", () => {
  state.parameters = {
    sections: [{ id: 'desktop', title: 'Desktop' }],
    rows: [
      { id: 'first', sectionId: 'desktop', columns: [{ id: 'column', component: null }] },
      { id: 'second', columns: [{ id: 'other', component: null }] },
    ],
  };

  render(<BoardEditBody />);

  const layout = state.layoutGetter?.();
  expect(layout?.rows).toEqual([
    expect.objectContaining({ id: 'first', sectionId: 'desktop' }),
    expect.not.objectContaining({ sectionId: expect.anything() }),
  ]);
});
