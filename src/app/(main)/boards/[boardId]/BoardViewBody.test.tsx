import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { BoardParameters, BoardRow } from '@/lib/types';
import { render, screen, within } from '@/test/render';

const boardId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const desktopId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const websiteId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const entityNames: Record<string, string> = { [desktopId]: 'Desktop', [websiteId]: 'Website' };

const currentBoard = vi.hoisted(() => ({
  value: { id: '', type: 'mixed', parameters: {} as BoardParameters },
}));

vi.mock('@/components/hooks', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/hooks')>()),
  useBoard: () => ({ board: currentBoard.value }),
}));

vi.mock('../useBoardEntityBadgeProps', () => ({
  useBoardEntityBadgeProps: (type?: string, id?: string) =>
    id ? { type, id, name: entityNames[id], domain: 'example.com' } : null,
}));

vi.mock('../useBoardEntityAvailability', () => ({
  useBoardEntityAvailability: () => ({ isLoading: false, isUnavailable: false }),
}));

vi.mock('../boardComponentRegistry', () => ({
  getComponentDefinition: () => ({ type: 'EventsMetricsBar' }),
}));

vi.mock('./BoardComponentRenderer', () => ({
  BoardComponentRenderer: () => null,
}));

import { BoardViewBody } from './BoardViewBody';

const panelRow = (id: string, titles: [string, string][], sectionId?: string): BoardRow => ({
  id,
  ...(sectionId ? { sectionId } : {}),
  columns: titles.map(([title, entityId], index) => ({
    id: `${id}-${index}`,
    component: { type: 'EventsMetricsBar', entityType: 'website', entityId, title },
  })),
});

const renderBoard = (parameters: BoardParameters) => {
  currentBoard.value = { id: boardId, type: 'mixed', parameters };
  return render(<BoardViewBody />, { route: `/boards/${boardId}` });
};

// The test providers draw a region of their own, so count the sections themselves.
const sectionCount = () => document.querySelectorAll('section').length;

// A panel's badge sits beside its title and shows its entity's name, so look for that name beside
// each title. The name finds the badge whether or not it is a link.
const besideTitle = (title: string) =>
  within(screen.getByRole('heading', { name: title }).parentElement as HTMLElement);

describe('BoardViewBody sections', () => {
  beforeEach(() => {
    currentBoard.value = { id: boardId, type: 'mixed', parameters: { rows: [] } };
  });

  test('renders a board without sections as plain rows, every panel with its badge', () => {
    renderBoard({
      rows: [
        panelRow('first', [['Active users', desktopId]]),
        panelRow('second', [['Traffic', websiteId]]),
      ],
    });

    expect(sectionCount()).toBe(0);
    expect(screen.getAllByRole('heading').map(heading => heading.textContent)).toEqual([
      'Active users',
      'Traffic',
    ]);
    expect(besideTitle('Active users').getByText('Desktop')).toBeInTheDocument();
    expect(besideTitle('Traffic').getByText('Website')).toBeInTheDocument();
  });

  test("sets a section's consecutive rows in one container headed by its entity", () => {
    renderBoard({
      sections: [{ id: 'desktop', entityType: 'website', entityId: desktopId }],
      rows: [
        panelRow('first', [['Active users', desktopId]], 'desktop'),
        panelRow('second', [['Finished a task', desktopId]], 'desktop'),
        panelRow('third', [['Traffic', websiteId]]),
      ],
    });

    expect(sectionCount()).toBe(1);
    const section = screen.getByRole('region', { name: 'Desktop' });
    expect(
      within(section)
        .getAllByRole('heading')
        .map(heading => heading.textContent),
    ).toEqual(['Desktop', 'Active users', 'Finished a task']);
    expect(within(section).queryByText('Traffic')).toBeNull();
    expect(screen.getByText('Traffic')).toBeInTheDocument();
  });

  test("drops only the badges that repeat the section's entity", () => {
    renderBoard({
      sections: [{ id: 'desktop', entityType: 'website', entityId: desktopId }],
      rows: [
        panelRow(
          'first',
          [
            ['Active users', desktopId],
            ['Traffic', websiteId],
          ],
          'desktop',
        ),
      ],
    });

    expect(besideTitle('Active users').queryByText('Desktop')).toBeNull();
    expect(besideTitle('Traffic').getByText('Website')).toBeInTheDocument();
  });

  test("heads a section with its title over its entity's name", () => {
    renderBoard({
      sections: [{ id: 'apps', title: 'Apps', entityType: 'website', entityId: desktopId }],
      rows: [panelRow('first', [['Active users', desktopId]], 'apps')],
    });

    expect(screen.getByRole('region', { name: 'Apps' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Desktop' })).toBeNull();
  });

  test('renders a row naming an unknown section as a plain row', () => {
    renderBoard({
      sections: [],
      rows: [panelRow('first', [['Active users', desktopId]], 'missing')],
    });

    expect(sectionCount()).toBe(0);
    expect(besideTitle('Active users').getByText('Desktop')).toBeInTheDocument();
  });
});
