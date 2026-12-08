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
  const { renderUrl } = useNavigation();
  const share = useShare();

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

  if (share) {
    return badge;
  }

  const path = boardId ? `/boards/${boardId}` : `${ENTITY_PATHS[type]}/${id}`;

  return (
    <Link href={renderUrl(path)} style={{ flexShrink: 0 }}>
      {badge}
    </Link>
  );
}
