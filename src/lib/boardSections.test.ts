import { describe, expect, test } from 'vitest';
import { groupBoardRows } from './boardSections';
import { getBoardEntityIds } from './boards';
import type { BoardRow, BoardSection } from './types';

const row = (id: string, sectionId?: string): BoardRow => ({
  id,
  columns: [],
  ...(sectionId ? { sectionId } : {}),
});

const firstSection: BoardSection = { id: 'first', title: 'First' };
const secondSection: BoardSection = { id: 'second', title: 'Second' };

const summary = (groups: ReturnType<typeof groupBoardRows>) =>
  groups.map(group => ({
    section: group.section?.id,
    rows: group.rows.map(boardRow => boardRow.id),
  }));

describe('groupBoardRows', () => {
  test('keeps a board without sections as one run of plain rows', () => {
    const groups = groupBoardRows([row('a'), row('b'), row('c')]);

    expect(summary(groups)).toEqual([{ section: undefined, rows: ['a', 'b', 'c'] }]);
  });

  test('puts consecutive rows naming the same section in one run, between plain rows', () => {
    const groups = groupBoardRows(
      [row('a', 'first'), row('b', 'first'), row('c'), row('d', 'second'), row('e', 'second')],
      [firstSection, secondSection],
    );

    expect(summary(groups)).toEqual([
      { section: 'first', rows: ['a', 'b'] },
      { section: undefined, rows: ['c'] },
      { section: 'second', rows: ['d', 'e'] },
    ]);
  });

  test('starts a new run when a row leaves its section and another comes back to it', () => {
    const groups = groupBoardRows(
      [row('a', 'first'), row('b', 'second'), row('c', 'first')],
      [firstSection, secondSection],
    );

    expect(summary(groups)).toEqual([
      { section: 'first', rows: ['a'] },
      { section: 'second', rows: ['b'] },
      { section: 'first', rows: ['c'] },
    ]);
    expect(new Set(groups.map(group => group.key)).size).toBe(3);
  });

  test('renders a row naming a section the board does not define as a plain row', () => {
    const groups = groupBoardRows([row('a', 'missing'), row('b')], [firstSection]);

    expect(summary(groups)).toEqual([{ section: undefined, rows: ['a', 'b'] }]);
  });

  test('takes no rows and no sections', () => {
    expect(groupBoardRows()).toEqual([]);
  });
});

describe('getBoardEntityIds with sections', () => {
  test("counts a section's entity as on the board, like a panel's", () => {
    const sectionWebsiteId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
    const panelWebsiteId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
    const pixelId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    const linkId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

    const ids = getBoardEntityIds({
      type: 'mixed',
      parameters: {
        sections: [
          { id: 'site', entityType: 'website', entityId: sectionWebsiteId },
          { id: 'pixel', entityType: 'pixel', entityId: pixelId },
          { id: 'link', entityType: 'link', entityId: linkId },
          { id: 'titled', title: 'No entity' },
        ],
        rows: [
          {
            id: 'row',
            sectionId: 'site',
            columns: [
              {
                id: 'column',
                component: { type: 'Goal', entityType: 'website', entityId: panelWebsiteId },
              },
            ],
          },
        ],
      },
    });

    expect(ids.websiteIds.sort()).toEqual([panelWebsiteId, sectionWebsiteId].sort());
    expect(ids.pixelIds).toEqual([pixelId]);
    expect(ids.linkIds).toEqual([linkId]);
  });
});
