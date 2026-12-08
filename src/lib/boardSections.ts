import type { BoardRow, BoardSection } from './types';

export interface BoardRowGroup {
  key: string;
  section?: BoardSection;
  rows: BoardRow[];
}

/**
 * Splits a board's rows into runs: consecutive rows naming the same known section form one run
 * inside that section, and every other row sits in a run with no section. A row naming a section
 * the board does not define renders as if it named none.
 */
export function groupBoardRows(
  rows: BoardRow[] = [],
  sections: BoardSection[] = [],
): BoardRowGroup[] {
  const sectionsById = new Map(sections.map(section => [section.id, section]));
  const groups: BoardRowGroup[] = [];

  for (const row of rows) {
    const section = row.sectionId ? sectionsById.get(row.sectionId) : undefined;
    const last = groups[groups.length - 1];

    if (last && last.section?.id === section?.id) {
      last.rows.push(row);
    } else {
      groups.push({ key: `${section?.id ?? 'rows'}:${row.id}`, section, rows: [row] });
    }
  }

  return groups;
}
