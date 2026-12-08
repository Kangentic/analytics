import { Icon, Row, Text } from '@umami/react-zen';
import { Favicon } from '@/components/common/Favicon';
import Link from '@/components/common/Link';
import { useNavigation, useShare } from '@/components/hooks';
import { Grid2x2, Link as LinkIcon } from '@/components/icons';
import type { BoardEntityType } from '@/lib/boards';

const ENTITY_PATHS: Record<BoardEntityType, string> = {
  website: '/websites',
  pixel: '/pixels',
  link: '/links',
};

/**
 * Where a board's mention of an entity leads: the board it is given, else the entity's own page.
 * Nowhere on a shared board, whose viewers cannot open either.
 */
export function useBoardEntityHref(type?: BoardEntityType, id?: string, boardId?: string) {
  const { renderUrl } = useNavigation();
  const share = useShare();

  if (share || !type || !id) {
    return undefined;
  }

  return renderUrl(boardId ? `/boards/${boardId}` : `${ENTITY_PATHS[type]}/${id}`);
}

export function BoardEntityBadge({
  type,
  id,
  name,
  domain,
  boardId,
}: {
  type: BoardEntityType;
  id: string;
  name: string;
  domain?: string;
  boardId?: string;
}) {
  const href = useBoardEntityHref(type, id, boardId);

  const badge = (
    <Row
      padding
      borderRadius="full"
      backgroundColor="surface"
      border
      gap="2"
      flexShrink={0}
      style={{ whiteSpace: 'nowrap' }}
    >
      <Icon>
        {type === 'pixel' ? (
          <Grid2x2 />
        ) : type === 'link' ? (
          <LinkIcon />
        ) : (
          <Favicon domain={domain} />
        )}
      </Icon>
      <Text size="sm">{name}</Text>
    </Row>
  );

  if (!href) {
    return badge;
  }

  return (
    <Link href={href} style={{ flexShrink: 0 }}>
      {badge}
    </Link>
  );
}
