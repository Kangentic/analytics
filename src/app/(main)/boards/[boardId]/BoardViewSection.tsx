import { Column, Heading, Icon, Row } from '@umami/react-zen';
import { type ReactNode, useId } from 'react';
import { Favicon } from '@/components/common/Favicon';
import Link from '@/components/common/Link';
import { useBoard } from '@/components/hooks';
import { Grid2x2, Link as LinkIcon } from '@/components/icons';
import { getEntityBoardId } from '@/lib/boards';
import type { BoardSection } from '@/lib/types';
import { useBoardEntityHref } from '../BoardEntityBadge';
import { useBoardEntityBadgeProps } from '../useBoardEntityBadgeProps';

/**
 * The heading a board section shows: its title, or else the name of the entity it is for. A
 * section for an entity links where that entity's badge would, since its panels drop the badge.
 */
export function BoardSectionHeading({ section }: { section: BoardSection }) {
  const { board } = useBoard();
  const entity = useBoardEntityBadgeProps(section.entityType, section.entityId);
  const href = useBoardEntityHref(
    entity?.type,
    section.entityId,
    getEntityBoardId(board, section.entityId),
  );
  const title = section.title || entity?.name;

  if (!title) {
    return null;
  }

  const heading = (
    <Row alignItems="center" gap="3">
      {entity && (
        <Icon size="md">
          {entity.type === 'pixel' ? (
            <Grid2x2 />
          ) : entity.type === 'link' ? (
            <LinkIcon />
          ) : (
            <Favicon domain={entity.domain} width={20} height={20} />
          )}
        </Icon>
      )}
      <Heading size="xl" weight="bold">
        {title}
      </Heading>
    </Row>
  );

  return href ? (
    <Link href={href} style={{ display: 'inline-flex' }}>
      {heading}
    </Link>
  ) : (
    heading
  );
}

/**
 * A run of board rows set apart from the rest of the board: one tinted container, headed by the
 * section's title or entity.
 */
export function BoardViewSection({
  section,
  children,
}: {
  section: BoardSection;
  children?: ReactNode;
}) {
  const headingId = useId();

  return (
    <Column
      as="section"
      aria-labelledby={headingId}
      gap="3"
      padding="4"
      border
      borderRadius
      backgroundColor="surface-sunken"
    >
      <div id={headingId}>
        <BoardSectionHeading section={section} />
      </div>
      {children}
    </Column>
  );
}
