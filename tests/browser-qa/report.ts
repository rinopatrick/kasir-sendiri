import type { AntiSlopFinding } from './render-analysis.ts';

export interface BrowserQaEvent {
  kind: 'console-error' | 'page-error' | 'network-error' | 'request-failed';
  message: string;
  url?: string;
  status?: number;
}

export interface BrowserQaSurfaceReport {
  name: string;
  viewport: 'desktop' | 'mobile';
  screenshot: string;
  antiSlop: readonly AntiSlopFinding[];
  focusVisible: boolean | 'not-testable';
  navHeight?: number;
  scrollWidth?: number;
  visibleText: readonly string[];
}

export interface BrowserQaDocumentedIssue {
  surface: string;
  viewport: 'desktop' | 'mobile';
  kind: string;
  message: string;
  reference: string;
  note: string;
}

export interface BrowserQaMarkdownInput {
  browserExecutable: string;
  baseUrl: string;
  apiPort: number;
  clientPort: number;
  fixtureDb: string;
  surfaces: readonly BrowserQaSurfaceReport[];
  networkAndRuntimeEvents: readonly BrowserQaEvent[];
  failures: readonly string[];
  pass: boolean;
  documentedIssues?: readonly BrowserQaDocumentedIssue[];
}

function focusLabel(value: boolean | 'not-testable'): string {
  if (value === 'not-testable') return 'n/a';
  return value ? 'visible' : 'not visible';
}

function findingCounts(surface: BrowserQaSurfaceReport): { errors: number; warnings: number } {
  return {
    errors: surface.antiSlop.filter((finding) => finding.severity === 'error').length,
    warnings: surface.antiSlop.filter((finding) => finding.severity === 'warning').length,
  };
}

export function renderBrowserQaMarkdown(report: BrowserQaMarkdownInput): string {
  const lines = [
    '# Browser QA report',
    '',
    `Pass: ${report.pass}`,
    `Browser: ${report.browserExecutable}`,
    `Client: ${report.baseUrl}`,
    `API port: ${report.apiPort}`,
    `Fixture DB: ${report.fixtureDb}`,
    '',
    '## Coverage',
    '| Surface | Viewport | Focus | Scroll px | Nav px | Anti-slop errors | Anti-slop warnings | Screenshot |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | --- |',
    ...report.surfaces.map((surface) => {
      const counts = findingCounts(surface);
      return `| ${surface.name} | ${surface.viewport} | ${focusLabel(surface.focusVisible)} | ${surface.scrollWidth === undefined ? 'n/a' : Math.round(surface.scrollWidth)} | ${surface.navHeight === undefined ? 'n/a' : Math.round(surface.navHeight)} | ${counts.errors} | ${counts.warnings} | ${surface.screenshot} |`;
    }),
    '',
    '## Failures',
    ...(report.failures.length === 0 ? ['- none'] : report.failures.map((failure) => `- ${failure}`)),
    '',
    '## Anti-slop warnings',
  ];
  const warnings = report.surfaces.flatMap((surface) => surface.antiSlop
    .filter((finding) => finding.severity === 'warning')
    .map((finding) => `- ${surface.name}/${surface.viewport} ${finding.kind}: ${finding.message}`));
  lines.push(...(warnings.length === 0 ? ['- none'] : warnings));
  lines.push('', '## Network/runtime events');
  lines.push(...(report.networkAndRuntimeEvents.length === 0
    ? ['- none']
    : report.networkAndRuntimeEvents.map((event) => `- ${event.kind}: ${event.message} ${event.url ?? ''}`.trim())));
  lines.push('', '## Documented known product issues');
  const documented = report.documentedIssues ?? [];
  lines.push(...(documented.length === 0
    ? ['- none']
    : documented.map((issue) => `- ${issue.surface}/${issue.viewport} ${issue.kind}: ${issue.message} — ${issue.reference}; ${issue.note}`)));
  lines.push('');
  return lines.join('\n');
}
