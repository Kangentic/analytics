import { Box, Row } from '@umami/react-zen';
import { useBoard } from '@/components/hooks';
import { getResolvedComponentEntity } from '@/lib/boards';
import type { BoardColumn } from '@/lib/types';
import { BoardViewColumn } from './BoardViewColumn';
import { MIN_COLUMN_WIDTH } from './boardConstants';

export function BoardViewRow({
  columns,
  showEntityBadges = true,
  sectionEntityId,
}: {
  columns: BoardColumn[];
  showEntityBadges?: boolean;
  /** The entity of the section holding this row: its section header names it, so its panels' badges would repeat it. */
  sectionEntityId?: string;
}) {
  const { board } = useBoard();

  return (
    <Row gap="3" width="100%" overflowX="auto">
      {columns.map(column => {
        const { entityId } = getResolvedComponentEntity(board, column.component);
        const namedBySection = !!sectionEntityId && entityId === sectionEntityId;

        return (
          <Box
            key={column.id}
            flexGrow={column.size ?? 1}
            flexShrink={1}
            flexBasis="0%"
            minWidth={`${MIN_COLUMN_WIDTH}px`}
          >
            <BoardViewColumn
              component={column.component}
              showEntityBadge={showEntityBadges && !namedBySection}
            />
          </Box>
        );
      })}
    </Row>
  );
}
