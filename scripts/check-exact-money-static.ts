/**
 * Exact-money static guard (slice EM-1).
 *
 * Scans production sources and fails on regression patterns the exact-money
 * migration forbids in new code:
 *
 * - no-new-real-money-column: new money/quantity/percent columns declared with
 *   SQLite REAL affinity. Legacy REAL columns are recorded in the baseline and
 *   retire in later slices; new ones never merge.
 * - no-new-epsilon-authority: new epsilon literals (1e-9-style negative-exponent
 *   scientific notation or EPSILON constants) used as comparison authority.
 * - no-parsefloat-conversion: any parseFloat conversion, the classic lossy path
 *   for exact wire fields.
 * - no-unsafe-number-conversion: Number(...) conversion of exact-wire-looking
 *   identifiers (*Minor, *Exact, *_minor, *_scaled, and similar).
 * - no-implicit-factor-100: arithmetic scaling by 100 on money-adjacent lines
 *   outside the explicit versioned legacy conversion authority.
 * - no-bigint-in-canonical-json: bigint literals or exact-value `.units`
 *   member access inside canonicalJson/canonicalPayloadHash payload arguments.
 * - no-legacy-only-movement-write: INSERT INTO movements writing legacy qty /
 *   unit_cost without their exact qty_scaled / unit_cost_minor counterparts
 *   (v18 inventory refresh addendum mandate).
 * - no-em10-retired-column-reference: SQL in scoped inventory/accounting
 *   production paths referencing columns or views physically retired by EM10.
 *   Existing transitional dual-schema references are frozen in the baseline;
 *   new references fail closed because they cannot execute after retirement.
 *
 * The guard is a ratchet: violations frozen in
 * scripts/exact-money-static-baseline.json are documented legacy debt owned by
 * later migration slices; anything not in the baseline fails the scan.
 * Regenerating the baseline is a separately commanded owner-reviewed action.
 *
 * Limitations (accepted, documented for reviewers): this is a lexical heuristic
 * scanner with targeted TypeScript AST analysis for Number conversion and factor-100 arithmetic. It does not parse regex literals, so a
 * regex containing the two-character slash-star sequence could blank following
 * text as a false comment (under-detection only, never over-detection). The
 * canonical-payload argument extraction does not resolve nested parenthesis edge
 * cases beyond one level, and interprocedural arithmetic remains heuristic. These limits are acceptable for a
 * migration-phase tripwire because detection recall is proven by the seeded
 * violation fixtures and the ratchet fails closed on every new hit.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import * as ts from 'typescript';

export const STATIC_GUARD_RULE_IDS = [
  'no-new-real-money-column',
  'no-new-epsilon-authority',
  'no-parsefloat-conversion',
  'no-unsafe-number-conversion',
  'no-implicit-factor-100',
  'no-bigint-in-canonical-json',
  'no-legacy-only-movement-write',
  'no-em10-retired-column-reference',
] as const;

export type StaticGuardRuleId = (typeof STATIC_GUARD_RULE_IDS)[number];

export interface StaticGuardViolation {
  readonly ruleId: StaticGuardRuleId;
  readonly path: string;
  readonly line: number;
  readonly snippet: string;
}

export interface StaticGuardBaselineEntry {
  readonly rule: string;
  readonly path: string;
  readonly fingerprint: string;
  readonly snippet: string;
  readonly note?: string;
  readonly owner?: string;
  readonly reason?: string;
  readonly issue?: string;
  readonly expiresOn?: string;
  readonly createdOn?: string;
}

export interface StaticGuardResult {
  readonly ok: boolean;
  readonly violations: readonly StaticGuardViolation[];
  readonly baselined: readonly StaticGuardViolation[];
  readonly staleBaselineEntries: readonly StaticGuardBaselineEntry[];
  readonly expiredBaselineEntries: readonly StaticGuardBaselineEntry[];
  readonly scannedFiles: number;
}

const MONEYISH_IDENTIFIER = /price|cost|amount|total|qty|quantity|percent|rate|cash|float|difference|discount|fee|gross|net|minor|scaled|balance|paid|change|money|value|tendered|financed|counted|expected|rupiah/i;

const MONEYISH_LINE_CONTEXT = /price|cost|amount|total|minor|major|cash|money|rupiah|\bsen\b|percent|discount|tendered|financed|change|float|counted|expected|difference|fee|gross|net|paid|balance|qty|quantity/i;

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Blanks out line and block comments while preserving string/template literal
 * contents (SQL lives inside template literals and must stay scannable) and
 * preserving string lengths/line structure so reported line numbers are exact.
 */
export function stripJsComments(source: string): string {
  const chars = source.split('');
  let index = 0;
  type Mode = 'code' | 'line' | 'block' | 'single' | 'double' | 'template';
  const stack: Mode[] = ['code'];
  const braceDepths: number[] = [];
  const blank = (at: number) => {
    if (chars[at] !== '\n') chars[at] = ' ';
  };
  while (index < chars.length) {
    const mode = stack[stack.length - 1];
    const ch = chars[index];
    const next = chars[index + 1];
    if (mode === 'code') {
      if (ch === '/' && next === '/') {
        blank(index); blank(index + 1);
        index += 2;
        stack.push('line');
        continue;
      }
      if (ch === '/' && next === '*') {
        blank(index); blank(index + 1);
        index += 2;
        stack.push('block');
        continue;
      }
      if (ch === "'") { stack.push('single'); index += 1; continue; }
      if (ch === '"') { stack.push('double'); index += 1; continue; }
      if (ch === '`') { stack.push('template'); index += 1; continue; }
      if (ch === '}' && braceDepths.length > 0) {
        braceDepths[braceDepths.length - 1] -= 1;
        if (braceDepths[braceDepths.length - 1] === 0) {
          braceDepths.pop();
          stack.pop();
        }
        index += 1;
        continue;
      }
      if (ch === '{' && braceDepths.length > 0) {
        braceDepths[braceDepths.length - 1] += 1;
      }
      index += 1;
      continue;
    }
    if (mode === 'line') {
      if (ch === '\n') { stack.pop(); continue; }
      blank(index);
      index += 1;
      continue;
    }
    if (mode === 'block') {
      if (ch === '*' && next === '/') {
        blank(index); blank(index + 1);
        index += 2;
        stack.pop();
        continue;
      }
      blank(index);
      index += 1;
      continue;
    }
    if (mode === 'single' || mode === 'double') {
      const quote = mode === 'single' ? "'" : '"';
      if (ch === '\\') { index += 2; continue; }
      if (ch === quote) { stack.pop(); index += 1; continue; }
      index += 1;
      continue;
    }
    // template literal: contents are scannable SQL/text, only the ${ ... }
    // holes re-enter code mode.
    if (ch === '\\') { index += 2; continue; }
    if (ch === '`') { stack.pop(); index += 1; continue; }
    if (ch === '$' && next === '{') {
      stack.push('code');
      braceDepths.push(1);
      index += 2;
      continue;
    }
    index += 1;
  }
  return chars.join('');
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (source[index] === '\n') line += 1;
  }
  return line;
}

function lineTextAt(source: string, offset: number): string {
  const start = source.lastIndexOf('\n', offset - 1) + 1;
  let end = source.indexOf('\n', offset);
  if (end === -1) end = source.length;
  return source.slice(start, end);
}

function snippetOf(text: string, maxLength = 140): string {
  const normalized = normalizeWhitespace(text);
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}…` : normalized;
}

interface ScanContext {
  readonly path: string;
  readonly raw: string;
  readonly stripped: string;
}

function scanRealColumns(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const pattern = /\b([a-z_][a-z0-9_]*)\s+REAL\b/gi;
  for (const match of ctx.stripped.matchAll(pattern)) {
    const column = match[1].toLowerCase();
    if (column === 'as') continue;
    if (!MONEYISH_IDENTIFIER.test(column)) continue;
    out.push({
      ruleId: 'no-new-real-money-column',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, match.index ?? 0),
      snippet: snippetOf(`${match[1]} REAL`),
    });
  }
}

function scanEpsilonAuthority(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const pattern = /\b\d+(?:\.\d+)?[eE]-\d+\b|\bEPSILON\b/g;
  for (const match of ctx.stripped.matchAll(pattern)) {
    const index = match.index ?? 0;
    out.push({
      ruleId: 'no-new-epsilon-authority',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, index),
      snippet: snippetOf(lineTextAt(ctx.stripped, index)),
    });
  }
}

function scanParseFloat(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const pattern = /\bparseFloat\s*\(/g;
  for (const match of ctx.stripped.matchAll(pattern)) {
    const index = match.index ?? 0;
    out.push({
      ruleId: 'no-parsefloat-conversion',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, index),
      snippet: snippetOf(lineTextAt(ctx.stripped, index)),
    });
  }
}

function scanUnsafeNumberConversion(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const sourceFile = ts.createSourceFile(
    ctx.path,
    ctx.stripped,
    ts.ScriptTarget.ES2024,
    true,
    ctx.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const numberAliases = new Set<string>();
  const aliasDeclarations: Array<{ name: string; initializer: string }> = [];
  const collectAliasDeclarations = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined && ts.isIdentifier(node.initializer)) {
      aliasDeclarations.push({ name: node.name.text, initializer: node.initializer.text });
    }
    ts.forEachChild(node, collectAliasDeclarations);
  };
  collectAliasDeclarations(sourceFile);
  let aliasesChanged = true;
  while (aliasesChanged) {
    aliasesChanged = false;
    for (const declaration of aliasDeclarations) {
      if ((declaration.initializer === 'Number' || numberAliases.has(declaration.initializer)) && !numberAliases.has(declaration.name)) {
        numberAliases.add(declaration.name);
        aliasesChanged = true;
      }
    }
  }
  const exactishText = (text: string): boolean => /minor|exact|scaled/i.test(text);
  const isCallCallee = (node: ts.Identifier): boolean =>
    ts.isCallExpression(node.parent) && node.parent.expression === node;
  const containsExactishValueReference = (root: ts.Node): boolean => {
    if (ts.isPropertyAccessExpression(root) && (root.name.text === 'lastInsertRowid' || root.name.text === 'changes')) return false;
    let found = false;
    const scan = (node: ts.Node): void => {
      if (found) return;
      // Do not treat SQL text or conversion helper names as value evidence; inspect
      // actual value references so Number(db.prepare(...).lastInsertRowid) is not
      // condemned merely because the SQL template mentions qty_scaled.
      if (ts.isIdentifier(node) && !isCallCallee(node) && exactishText(node.text)) found = true;
      if (ts.isPropertyAccessExpression(node) && exactishText(node.name.text)) found = true;
      ts.forEachChild(node, scan);
    };
    scan(root);
    return found;
  };
  const report = (node: ts.Node): void => {
    const index = node.getStart(sourceFile);
    out.push({
      ruleId: 'no-unsafe-number-conversion',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, index),
      snippet: snippetOf(lineTextAt(ctx.stripped, index)),
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const callee = node.expression.text;
      if ((callee === 'Number' || numberAliases.has(callee)) && node.arguments.some((argument) => containsExactishValueReference(argument))) {
        report(node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function scanImplicitFactor100(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const seen = new Set<string>();
  const report = (index: number): void => {
    const line = lineTextAt(ctx.stripped, index);
    if (!MONEYISH_LINE_CONTEXT.test(line)) return;
    const key = `${lineNumberAt(ctx.stripped, index)}:${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      ruleId: 'no-implicit-factor-100',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, index),
      snippet: snippetOf(line),
    });
  };

  // Lexical scan still covers SQL and other string-embedded source, where the
  // TypeScript AST intentionally does not interpret template text as code.
  const pattern = /[*\/]\s*100(?!\d)|(?<![\d.])100\s*\*(?!\d)/g;
  for (const match of ctx.stripped.matchAll(pattern)) report(match.index ?? 0);

  const sourceFile = ts.createSourceFile(
    ctx.path,
    ctx.stripped,
    ts.ScriptTarget.ES2024,
    true,
    ctx.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const constants = new Map<string, number>();
  const numericValue = (node: ts.Expression): number | undefined => {
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (ts.isIdentifier(node)) return constants.get(node.text);
    if (ts.isParenthesizedExpression(node)) return numericValue(node.expression);
    if (ts.isPrefixUnaryExpression(node)) {
      const value = numericValue(node.operand);
      if (value === undefined) return undefined;
      if (node.operator === ts.SyntaxKind.MinusToken) return -value;
      if (node.operator === ts.SyntaxKind.PlusToken) return value;
      return undefined;
    }
    if (ts.isBinaryExpression(node)) {
      const left = numericValue(node.left);
      const right = numericValue(node.right);
      if (left === undefined || right === undefined) return undefined;
      switch (node.operatorToken.kind) {
        case ts.SyntaxKind.AsteriskToken: return left * right;
        case ts.SyntaxKind.SlashToken: return right === 0 ? undefined : left / right;
        case ts.SyntaxKind.PlusToken: return left + right;
        case ts.SyntaxKind.MinusToken: return left - right;
        default: return undefined;
      }
    }
    return undefined;
  };
  const collectConstants = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      const value = numericValue(node.initializer);
      if (value !== undefined) constants.set(node.name.text, value);
    }
    ts.forEachChild(node, collectConstants);
  };
  collectConstants(sourceFile);

  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.AsteriskToken || node.operatorToken.kind === ts.SyntaxKind.SlashToken)) {
      if (numericValue(node.left) === 100 || numericValue(node.right) === 100) report(node.getStart(sourceFile));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function scanBigintInCanonicalJson(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const calls = /\b(?:canonicalJson|canonicalPayloadHash)\s*\(/g;
  for (const match of ctx.stripped.matchAll(calls)) {
    const openIndex = (match.index ?? 0) + match[0].length - 1;
    const argumentText = balancedParenText(ctx.stripped, openIndex);
    if (argumentText === undefined) continue;
    for (const inner of argumentText.matchAll(/\b\d+n\b/g)) {
      const absolute = openIndex + 1 + (inner.index ?? 0);
      out.push({
        ruleId: 'no-bigint-in-canonical-json',
        path: ctx.path,
        line: lineNumberAt(ctx.stripped, absolute),
        snippet: snippetOf(lineTextAt(ctx.stripped, absolute)),
      });
    }
    for (const inner of argumentText.matchAll(/\.units\b/g)) {
      const absolute = openIndex + 1 + (inner.index ?? 0);
      out.push({
        ruleId: 'no-bigint-in-canonical-json',
        path: ctx.path,
        line: lineNumberAt(ctx.stripped, absolute),
        snippet: snippetOf(lineTextAt(ctx.stripped, absolute)),
      });
    }
  }
}

function balancedParenText(source: string, openIndex: number): string | undefined {
  if (source[openIndex] !== '(') return undefined;
  let depth = 0;
  let index = openIndex;
  while (index < source.length) {
    const ch = source[index];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quoteEnd = skipQuoted(source, index, ch);
      if (quoteEnd === undefined) return undefined;
      index = quoteEnd;
      continue;
    }
    if (ch === '(') depth += 1;
    if (ch === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, index);
    }
    index += 1;
  }
  return undefined;
}

function skipQuoted(source: string, start: number, quote: string): number | undefined {
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === '\\') { index += 2; continue; }
    if (source[index] === quote) return index + 1;
    index += 1;
  }
  return undefined;
}

const EM10_RETIRED_TABLE_COLUMNS = [
  ['items', ['price']],
  ['movements', ['qty', 'unit_cost', 'unit_price', 'discount_percent']],
  ['sale_documents', ['total', 'total_paid', 'change_amount']],
  ['payment_allocations', ['amount']],
  ['cash_sessions', ['opening_float', 'expected_cash', 'counted_cash', 'difference']],
  ['receivable_reminder_outbox_items', ['amount']],
] as const;

function em10RetiredGuardScope(path: string): boolean {
  return /(?:^|\/)src\/(opname|sales-returns|accounting|receivables|receivable-reminders)\//.test(path)
    || /(?:^|\/)src\/(posting|payments|read-models)\.ts$/.test(path);
}

function sqlReferencesTable(sql: string, table: string): boolean {
  return new RegExp(`\\b(?:from|into|update|join)\\s+${table}\\b`, 'i').test(sql);
}

function scanEm10RetiredColumnReferences(ctx: ScanContext, out: StaticGuardViolation[]): void {
  if (!em10RetiredGuardScope(ctx.path)) return;
  const sourceFile = ts.createSourceFile(
    ctx.path,
    ctx.stripped,
    ts.ScriptTarget.ES2024,
    true,
    ctx.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const sqlOccurrences = new Map<string, number>();
  const report = (node: ts.Node, objectName: string, sql: string): void => {
    const index = node.getStart(sourceFile);
    const sqlHash = createHash('sha1').update(sql, 'utf8').digest('hex').slice(0, 12);
    const occurrenceKey = `${objectName}|${sqlHash}`;
    const occurrence = (sqlOccurrences.get(occurrenceKey) ?? 0) + 1;
    sqlOccurrences.set(occurrenceKey, occurrence);
    out.push({
      ruleId: 'no-em10-retired-column-reference',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, index),
      snippet: snippetOf(`${objectName} retired in EM10 [sql ${sqlHash} occurrence ${occurrence}]: ${lineTextAt(ctx.stripped, index)}`),
    });
  };
  const scanSqlNode = (node: ts.Node): void => {
    const sql = normalizeWhitespace(node.getText(sourceFile));
    const withoutExactAliases = sql.replace(/\bAS\s+(qty|unit_cost|unit_price|discount_percent|amount|opening_float|expected_cash|counted_cash|difference|total|total_paid|change_amount|price)\b/gi, 'AS exact_projection_alias');
    for (const [table, columns] of EM10_RETIRED_TABLE_COLUMNS) {
      if (!sqlReferencesTable(sql, table)) continue;
      const retiredColumns = columns.filter((column) => new RegExp(`\\b${column}\\b`, 'i').test(withoutExactAliases));
      if (retiredColumns.length > 0) report(node, `${table}.${retiredColumns.join('+')}`, sql);
    }
    if (/\b(?:from|join)\s+movement_stock\b/i.test(sql)) report(node, 'movement_stock', sql);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) scanSqlNode(node);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function scanLegacyOnlyMovementWrites(ctx: ScanContext, out: StaticGuardViolation[]): void {
  const pattern = /\bINSERT\s+INTO\s+movements\s*\(([^)]*)\)/gi;
  for (const match of ctx.stripped.matchAll(pattern)) {
    const columns = (match[1] ?? '')
      .split(',')
      .map((column) => column.trim().toLowerCase().replace(/["'`]/g, ''))
      .filter((column) => column.length > 0);
    const missing: string[] = [];
    if (columns.includes('qty') && !columns.includes('qty_scaled')) missing.push('qty without qty_scaled');
    if (columns.includes('unit_cost') && !columns.includes('unit_cost_minor')) missing.push('unit_cost without unit_cost_minor');
    if (missing.length === 0) continue;
    const index = match.index ?? 0;
    out.push({
      ruleId: 'no-legacy-only-movement-write',
      path: ctx.path,
      line: lineNumberAt(ctx.stripped, index),
      snippet: snippetOf(`${normalizeWhitespace(match[0])} -- ${missing.join('; ')}`),
    });
  }
}

const RULE_SCANNERS: Record<StaticGuardRuleId, (ctx: ScanContext, out: StaticGuardViolation[]) => void> = {
  'no-new-real-money-column': scanRealColumns,
  'no-new-epsilon-authority': scanEpsilonAuthority,
  'no-parsefloat-conversion': scanParseFloat,
  'no-unsafe-number-conversion': scanUnsafeNumberConversion,
  'no-implicit-factor-100': scanImplicitFactor100,
  'no-bigint-in-canonical-json': scanBigintInCanonicalJson,
  'no-legacy-only-movement-write': scanLegacyOnlyMovementWrites,
  'no-em10-retired-column-reference': scanEm10RetiredColumnReferences,
};

function collectSourceFiles(scanDir: string, baseDir: string, out: string[]): void {
  const stat = statSync(scanDir);
  if (stat.isFile()) {
    if (/\.tsx?$/.test(scanDir)) out.push(scanDir);
    return;
  }
  for (const entry of readdirSync(scanDir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(scanDir, entry);
    const entryStat = statSync(full);
    if (entryStat.isDirectory()) {
      collectSourceFiles(full, baseDir, out);
    } else if (/\.tsx?$/.test(entry)) {
      out.push(full);
    }
  }
}

export function fingerprintViolation(violation: { ruleId: string; path: string; snippet: string }): string {
  return createHash('sha1')
    .update(`${violation.ruleId}|${violation.path}|${normalizeWhitespace(violation.snippet)}`, 'utf8')
    .digest('hex');
}

export interface StaticGuardBaselineFile {
  readonly version: string;
  readonly entries: readonly StaticGuardBaselineEntry[];
}

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function baselineEntryExpired(entry: StaticGuardBaselineEntry, today: string): boolean {
  return entry.expiresOn !== undefined && today > entry.expiresOn;
}

export function loadStaticGuardBaseline(path: string): StaticGuardBaselineFile {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as StaticGuardBaselineFile;
  if (parsed.version !== 'exact-money-static-baseline-v2') {
    throw new Error(`exact-money static baseline version mismatch in ${path}`);
  }
  for (const entry of parsed.entries) {
    const provenanceComplete = [entry.owner, entry.reason, entry.issue, entry.expiresOn, entry.createdOn]
      .every((value) => typeof value === 'string' && value.trim().length > 0);
    const placeholder = [entry.owner, entry.reason, entry.issue, entry.note]
      .some((value) => typeof value === 'string' && /TODO|owner-reviewed baseline note|TBD/i.test(value));
    if (!provenanceComplete || placeholder || !validIsoDate(entry.expiresOn ?? '') || !validIsoDate(entry.createdOn ?? '')) {
      throw new Error(`exact-money static baseline entry lacks owner-approved provenance in ${path}: ${entry.rule} ${entry.path}`);
    }
  }
  return parsed;
}

export function scanExactMoneyStatic(scanDir: string): { violations: StaticGuardViolation[]; scannedFiles: number } {
  const files: string[] = [];
  collectSourceFiles(scanDir, scanDir, files);
  files.sort();
  const violations: StaticGuardViolation[] = [];
  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const stripped = stripJsComments(raw);
    const path = file.split(sep).join('/');
    const ctx: ScanContext = { path, raw, stripped };
    for (const scanner of Object.values(RULE_SCANNERS)) scanner(ctx, violations);
  }
  return { violations, scannedFiles: files.length };
}

export function runExactMoneyStaticGuard(options: {
  readonly scanDir: string;
  readonly baselineEntries?: readonly StaticGuardBaselineEntry[];
  readonly now?: string;
}): StaticGuardResult {
  const { violations: all, scannedFiles } = scanExactMoneyStatic(options.scanDir);
  const baselineEntries = options.baselineEntries ?? [];
  const today = options.now ?? new Date().toISOString().slice(0, 10);
  const expiredBaselineEntries = baselineEntries.filter((entry) => baselineEntryExpired(entry, today));
  const activeBaselineEntries = baselineEntries.filter((entry) => !baselineEntryExpired(entry, today));
  const fingerprints = new Map(activeBaselineEntries.map((entry) => [entry.fingerprint, entry]));
  const violations: StaticGuardViolation[] = [];
  const baselined: StaticGuardViolation[] = [];
  const seen = new Set<string>();
  for (const violation of all) {
    const fingerprint = fingerprintViolation(violation);
    if (fingerprints.has(fingerprint)) {
      baselined.push(violation);
      seen.add(fingerprint);
    } else {
      violations.push(violation);
    }
  }
  const staleBaselineEntries = activeBaselineEntries.filter((entry) => !seen.has(entry.fingerprint));
  return {
    ok: violations.length === 0 && staleBaselineEntries.length === 0 && expiredBaselineEntries.length === 0,
    violations,
    baselined,
    staleBaselineEntries,
    expiredBaselineEntries,
    scannedFiles,
  };
}

function formatViolation(violation: StaticGuardViolation): string {
  return `${violation.ruleId} ${violation.path}:${violation.line} ${violation.snippet}`;
}

function parseArgs(argv: readonly string[]): { scanDir: string; baselinePath: string | null } {
  let scanDir = 'src';
  let baselinePath: string | null = 'scripts/exact-money-static-baseline.json';
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--scan-dir') {
      scanDir = argv[index + 1];
      index += 1;
    } else if (arg === '--baseline') {
      baselinePath = argv[index + 1];
      index += 1;
    } else if (arg === '--no-baseline') {
      baselinePath = null;
    } else if (arg === '--write-baseline') {
      throw new Error('--write-baseline is retired; use scripts/write-exact-money-static-baseline.ts with owner-approved provenance');
    } else {
      throw new Error(`unknown exact-money static guard argument: ${arg}`);
    }
  }
  return { scanDir, baselinePath };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const baselineEntries = args.baselinePath === null ? [] : loadStaticGuardBaseline(args.baselinePath).entries;
  const result = runExactMoneyStaticGuard({ scanDir: args.scanDir, baselineEntries });
  for (const violation of result.violations) {
    console.error(`violation: ${formatViolation(violation)}`);
  }
  for (const violation of result.baselined) {
    console.log(`baselined debt: ${formatViolation(violation)}`);
  }
  for (const entry of result.staleBaselineEntries) {
    console.log(`stale baseline entry (debt removed or code changed; review and prune): ${entry.rule} ${entry.path} ${entry.snippet}`);
  }
  for (const entry of result.expiredBaselineEntries) {
    console.error(`expired baseline entry (owner review expired on ${entry.expiresOn}): ${entry.rule} ${entry.path} ${entry.snippet}`);
  }
  if (!result.ok) {
    console.error(`exact-money static guard: ${result.violations.length} violation(s) in ${result.scannedFiles} scanned files`);
    process.exit(1);
  }
  console.log(`exact-money static guard: ok (${result.scannedFiles} files scanned, ${result.baselined.length} baselined legacy debt entries)`);
}

const isMain = process.argv[1] !== undefined && /check-exact-money-static\.ts$/.test(process.argv[1]);
if (isMain) main();
