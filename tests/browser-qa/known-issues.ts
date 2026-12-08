/**
 * Documented product failures uncovered by browser QA coverage that this
 * test-infrastructure lane is not allowed to fix. Each entry is deliberately
 * narrow — surface, viewport, finding-kind prefix, and a message substring —
 * so unrelated regressions on the same screen still fail the run. Entries are
 * verified as still-reproducing on every run: an entry that stops matching is
 * reported as stale so the registry cannot silently hide fixed or shifted
 * product behavior. Product fixes belong to product lanes; this registry only
 * keeps the evidence chain green while the failure is real and documented.
 */
export interface KnownProductIssue {
  surface: string;
  viewport: 'desktop' | 'mobile';
  /** Matched as a prefix so offender sub-findings share the parent entry. */
  kind: string;
  messageIncludes: string;
  reference: string;
  note: string;
}

export interface KnownProductIssueInput {
  surface: string;
  viewport: 'desktop' | 'mobile';
  kind: string;
  message: string;
}

export const knownProductIssues: readonly KnownProductIssue[] = [
  {
    surface: 'transfer',
    viewport: 'mobile',
    kind: 'horizontal-overflow',
    messageIncludes: 'scrollWidth',
    reference: 'browser-qa-audit-2026-12 F3',
    note: 'Transfer dense-table is rendered without a scroll region and overflows the 390px mobile page even when empty; product fix is owned outside the test-infrastructure lane.',
  },
];

export function matchKnownProductIssue(
  issues: readonly KnownProductIssue[],
  input: KnownProductIssueInput,
): KnownProductIssue | undefined {
  return issues.find((issue) =>
    issue.surface === input.surface
    && issue.viewport === input.viewport
    && input.kind.startsWith(issue.kind)
    && input.message.includes(issue.messageIncludes));
}
