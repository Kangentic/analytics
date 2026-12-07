import { renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

const entityId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

vi.mock('@/components/hooks', () => ({
  useWebsiteQuery: (id?: string) => ({
    data: id ? { name: 'Example website', domain: 'example.com' } : undefined,
  }),
  usePixelQuery: (id?: string) => ({ data: id ? { name: 'Example pixel' } : undefined }),
  useLinkQuery: (id?: string) => ({ data: id ? { name: 'Example link' } : undefined }),
}));

import { useBoardEntityBadgeProps } from './useBoardEntityBadgeProps';

describe('useBoardEntityBadgeProps', () => {
  test('returns the website with its id and domain', () => {
    const { result } = renderHook(() => useBoardEntityBadgeProps('website', entityId));

    expect(result.current).toEqual({
      type: 'website',
      id: entityId,
      name: 'Example website',
      domain: 'example.com',
    });
  });

  test.each([
    ['pixel', 'Example pixel'],
    ['link', 'Example link'],
  ] as const)('returns the %s with its id', (type, name) => {
    const { result } = renderHook(() => useBoardEntityBadgeProps(type, entityId));

    expect(result.current).toEqual({ type, id: entityId, name });
  });

  test('returns nothing when disabled', () => {
    const { result } = renderHook(() => useBoardEntityBadgeProps('website', entityId, false));

    expect(result.current).toBeNull();
  });
});
