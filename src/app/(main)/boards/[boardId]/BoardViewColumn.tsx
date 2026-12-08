import { Column, Heading, Row, Text } from '@umami/react-zen';
import { Empty } from '@/components/common/Empty';
import { Panel } from '@/components/common/Panel';
import { useBoard } from '@/components/hooks';
import {
  getBoardType,
  getEntityBoardId,
  getResolvedComponentEntity,
  isOpenBoardType,
} from '@/lib/boards';
import type { BoardComponentConfig } from '@/lib/types';
import { BoardEntityBadge } from '../BoardEntityBadge';
import { getComponentDefinition } from '../boardComponentRegistry';
import { useBoardEntityAvailability } from '../useBoardEntityAvailability';
import { useBoardEntityBadgeProps } from '../useBoardEntityBadgeProps';
import { BoardComponentRenderer } from './BoardComponentRenderer';

export function BoardViewColumn({
  component,
  showEntityBadge = true,
}: {
  component?: BoardComponentConfig;
  showEntityBadge?: boolean;
}) {
  const { board } = useBoard();
  const boardType = getBoardType(board);
  const definition = component ? getComponentDefinition(component.type) : undefined;
  const { entityType, entityId } = getResolvedComponentEntity(board, component);
  const entityBadge = useBoardEntityBadgeProps(entityType, entityId, showEntityBadge);
  const { isLoading, isUnavailable } = useBoardEntityAvailability(entityType, entityId);

  if (!component || (!entityId && definition?.requiresWebsite !== false)) {
    return null;
  }

  const title = component.title;
  const description = component.description;

  const showBadge = showEntityBadge && isOpenBoardType(boardType) && !!entityBadge;

  return (
    <Panel height="100%">
      {showBadge ? (
        <Row justifyContent={title ? 'space-between' : 'flex-end'} alignItems="flex-start" gap="3">
          {title && <Heading style={{ minWidth: 0, overflowWrap: 'break-word' }}>{title}</Heading>}
          <BoardEntityBadge {...entityBadge} boardId={getEntityBoardId(board, entityId)} />
        </Row>
      ) : (
        title && <Heading>{title}</Heading>
      )}
      {description && <Text color="muted">{description}</Text>}
      <Column width="100%" height="100%" style={{ minHeight: 0 }}>
        <Column width="100%" flexGrow={1} style={{ minHeight: 0 }}>
          {!isLoading &&
            (isUnavailable ? (
              <Empty message="Selected item is no longer available." />
            ) : (
              <BoardComponentRenderer
                config={component}
                websiteId={entityId}
                entityType={entityType}
              />
            ))}
        </Column>
      </Column>
    </Panel>
  );
}
