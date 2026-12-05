import type { PostingActor } from '../../src/posting.ts';

export function testActor(
  permissions: string[] = [],
  overrides: Partial<Omit<PostingActor, 'permissions'>> = {},
): PostingActor {
  return {
    id: 'usr_test_owner',
    permissions: [...permissions],
    deviceId: 'dev_test',
    sessionId: 'ses_test',
    ...overrides,
  };
}
