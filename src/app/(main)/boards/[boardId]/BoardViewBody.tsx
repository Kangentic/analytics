import { Column } from '@umami/react-zen';
import { useBoard } from '@/components/hooks';
import { groupBoardRows } from '@/lib/boardSections';
import { BoardViewRow } from './BoardViewRow';
import { BoardViewSection } from './BoardViewSection';

export function BoardViewBody({ showEntityBadges = true }: { showEntityBadges?: boolean }) {
  const { board } = useBoard();
  const groups = groupBoardRows(board?.parameters?.rows, board?.parameters?.sections);

  return (
    <Column gap="3">
      {groups.map(({ key, section, rows }) => {
        const boardRows = rows.map(row => (
          <BoardViewRow
            key={row.id}
            columns={row.columns}
            showEntityBadges={showEntityBadges}
            sectionEntityId={section?.entityId}
          />
        ));

        return section ? (
          <BoardViewSection key={key} section={section}>
            {boardRows}
          </BoardViewSection>
        ) : (
          boardRows
        );
      })}
    </Column>
  );
}
