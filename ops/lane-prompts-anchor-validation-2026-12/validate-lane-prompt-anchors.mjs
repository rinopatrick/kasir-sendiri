#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_PROMPTS = 'lane-prompts/post-migration';
const DEFAULT_OUT = 'ops/lane-prompts-anchor-validation-2026-12';
const EXTENSIONS = ['ts', 'tsx', 'js', 'jsx', 'json', 'md', 'sql', 'html', 'css', 'yml', 'yaml', 'toml', 'mjs', 'cjs'];
const extPattern = EXTENSIONS.join('|');
const rangeListPattern = String.raw`(?:\d+(?:\s*-\s*\d+)?\+?)(?:\s*,\s*\d+(?:\s*-\s*\d+)?\+?)*`;
const fileRefPattern = new RegExp(String.raw`(?<![\w.*?/-])((?:[A-Za-z0-9_.*-]+/)*[A-Za-z0-9_.*-]+\.(?:${extPattern}))(?::(${rangeListPattern}))?(?![\w-])`, 'g');
const directoryRefPattern = /(?<![\w./-])((?:src|scripts|tests|docs|ops|lane-prompts)(?:\/[A-Za-z0-9_.-]+)+\/)(?![\w-])/g;
const continuationPattern = /`((?::\d+(?:\s*-\s*\d+)?\+?)(?:\s*,\s*:\d+(?:\s*-\s*\d+)?\+?)*)`/g;
const naturalLinePattern = /(?:\bsekitar\s+)?\b(?:lines?|baris)\s+(\d+)(?:\s*-\s*(\d+))?/gi;
const approximateRangePattern = /sekitar\s+(\d+)\s*-\s*(\d+)/gi;
const commandStartPattern = /^(npm|node|npx|rg|git)\b/;

function parseArgs(argv) {
  const options = { prompts: DEFAULT_PROMPTS, out: DEFAULT_OUT, root: process.cwd() };
  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--prompts') options.prompts = argv[++index];
    else if (arg === '--out') options.out = argv[++index];
    else if (arg === '--root') options.root = argv[++index];
    else if (arg === '--help') {
      console.log('Usage: node validate-lane-prompt-anchors.mjs [--root <repo>] [--prompts <dir>] [--out <dir>]');
      process.exit(0);
    } else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function posix(filePath) {
  return filePath.replaceAll('\\', '/');
}

function git(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function walkFiles(root, relativeDir, output = []) {
  const absolute = path.join(root, relativeDir);
  if (!fs.existsSync(absolute)) return output;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const rel = posix(path.join(relativeDir, entry.name));
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walkFiles(root, rel, output);
    } else if (entry.isFile()) output.push(rel);
  }
  return output;
}

function buildRepoIndex(root) {
  const files = [];
  for (const dir of ['src', 'scripts', 'tests', 'docs', 'ops', 'lane-prompts']) walkFiles(root, dir, files);
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isFile() && EXTENSIONS.some((ext) => entry.name.endsWith(`.${ext}`))) files.push(entry.name);
  }
  const byBasename = new Map();
  for (const file of files) {
    const base = path.posix.basename(file);
    if (!byBasename.has(base)) byBasename.set(base, []);
    byBasename.get(base).push(file);
  }
  return { files, byBasename };
}

function globToRegExp(pattern) {
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        source += '.*';
        index += 1;
      } else source += '[^/]*';
    } else if (char === '?') source += '[^/]';
    else source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

function resolveReference(root, index, rawPath, baseDir = null) {
  const normalized = rawPath.replace(/^\.\//, '');
  if (baseDir && !normalized.includes('/') && fs.existsSync(path.join(root, `${baseDir}${normalized}`))) {
    return { status: 'exists-contextual-shorthand', resolvedPath: `${baseDir}${normalized}`, matches: [`${baseDir}${normalized}`] };
  }
  if (normalized.includes('...') || normalized.includes('<') || normalized.includes('>') || /^\.[A-Za-z0-9]/.test(normalized)) return { status: 'template-path', resolvedPath: normalized, matches: [] };
  if (/[*?]/.test(normalized)) {
    const re = globToRegExp(normalized);
    const matches = index.files.filter((file) => re.test(file));
    return {
      status: matches.length > 0 ? 'glob-valid' : 'glob-no-match',
      resolvedPath: normalized,
      matches,
    };
  }
  const absolute = path.join(root, normalized);
  if (fs.existsSync(absolute)) {
    const stat = fs.statSync(absolute);
    return { status: stat.isDirectory() ? 'directory-valid' : 'exists', resolvedPath: normalized, matches: [normalized] };
  }
  if (!normalized.includes('/')) {
    const matches = index.byBasename.get(normalized) ?? [];
    if (matches.length === 1) return { status: 'exists-shorthand-resolved', resolvedPath: matches[0], matches };
    if (matches.length > 1) return { status: 'unresolved-ambiguous-shorthand', resolvedPath: normalized, matches };
  }
  return { status: 'missing', resolvedPath: normalized, matches: [] };
}

function parseRanges(rangeText) {
  if (!rangeText) return [null];
  return rangeText.split(',').map((part) => {
    const cleanedPart = part.trim();
    const openEnded = cleanedPart.endsWith('+');
    const pieces = cleanedPart.replace(/\+$/, '').split(/\s*-\s*/);
    const start = Number(pieces[0]);
    const end = Number(pieces[1] ?? pieces[0]);
    return { start, end, openEnded };
  });
}

function nearestPathBefore(fileMatches, position) {
  let best = null;
  for (const match of fileMatches) {
    if (match.index < position && (!best || match.index > best.index)) best = match;
  }
  return best?.path ?? null;
}

function addReference(references, seen, reference) {
  const key = [reference.promptLine, reference.rawPath, reference.start ?? '', reference.end ?? '', reference.kind].join('|');
  if (seen.has(key)) return;
  seen.add(key);
  references.push(reference);
}

function extractReferences(promptFile, text) {
  const references = [];
  const seen = new Set();
  const lines = text.split(/\r?\n/);
  let inFence = false;
  let lastAnchorPath = null;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const lineNo = lineIndex + 1;
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (line.trim() === '' || /^\s*#/.test(line)) lastAnchorPath = null;
    const fileMatches = [];
    let explicitAnchorCount = 0;
    let lastExplicitAnchor = null;
    fileRefPattern.lastIndex = 0;
    for (const match of line.matchAll(fileRefPattern)) {
      const rawPath = match[1];
      const owner = nearestPathBefore(fileMatches, match.index ?? 0);
      const baseDir = !rawPath.includes('/') && owner?.includes('/') ? owner.replace(/[^/]+$/, '') : null;
      fileMatches.push({ path: rawPath, index: match.index ?? 0 });
      const ranges = parseRanges(match[2]);
      for (const range of ranges) {
        addReference(references, seen, {
          promptFile,
          promptLine: lineNo,
          raw: range ? `${rawPath}:${range.start}${range.end === range.start ? '' : `-${range.end}`}` : rawPath,
          rawPath,
          baseDir,
          start: range?.start ?? null,
          end: range?.end ?? null,
          openEnded: range?.openEnded ?? false,
          kind: range ? 'explicit-file-line' : 'file-only',
          context: line.trim(),
        });
      }
      if (match[2]) {
        explicitAnchorCount += 1;
        lastExplicitAnchor = rawPath;
      }
    }
    if (explicitAnchorCount === 1) lastAnchorPath = lastExplicitAnchor;
    directoryRefPattern.lastIndex = 0;
    for (const match of line.matchAll(directoryRefPattern)) {
      addReference(references, seen, {
        promptFile,
        promptLine: lineNo,
        raw: match[1],
        rawPath: match[1],
        start: null,
        end: null,
        kind: 'directory',
        context: line.trim(),
      });
    }
    continuationPattern.lastIndex = 0;
    for (const match of line.matchAll(continuationPattern)) {
      const owner = nearestPathBefore(fileMatches, match.index ?? 0) ?? lastAnchorPath;
      if (!owner) continue;
      const body = match[1];
      for (const part of body.split(',')) {
        const cleaned = part.trim().replace(/^:/, '');
        const openEnded = cleaned.endsWith('+');
        const [startText, endText] = cleaned.replace(/\+$/, '').split(/\s*-\s*/);
        const start = Number(startText);
        const end = Number(endText ?? startText);
        addReference(references, seen, {
          promptFile,
          promptLine: lineNo,
          raw: `${owner}:${start}${end === start ? '' : `-${end}`}`,
          rawPath: owner,
          start,
          end,
          openEnded,
          kind: 'continuation-file-line',
          context: line.trim(),
        });
      }
    }
    for (const pattern of [naturalLinePattern, approximateRangePattern]) {
      pattern.lastIndex = 0;
      for (const match of line.matchAll(pattern)) {
        const owner = nearestPathBefore(fileMatches, match.index ?? 0) ?? lastAnchorPath;
        if (!owner) continue;
        const start = Number(match[1]);
        const end = Number(match[2] ?? match[1]);
        addReference(references, seen, {
          promptFile,
          promptLine: lineNo,
          raw: `${owner}:${start}${end === start ? '' : `-${end}`}`,
          rawPath: owner,
          start,
          end,
          kind: pattern === naturalLinePattern ? 'natural-language-line' : 'approximate-line-range',
          context: line.trim(),
        });
      }
    }
  }
  return references;
}

function splitShellWords(input) {
  const words = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (const match of input.matchAll(pattern)) words.push(match[1] ?? match[2] ?? match[3]);
  return words;
}

function looksLikeCommand(text) {
  return commandStartPattern.test(text.trim());
}

function extractCommands(promptFile, text) {
  const commands = [];
  const seen = new Set();
  const add = (lineNo, command, source) => {
    const cleaned = command.trim().replace(/[.;]$/, '');
    if (!looksLikeCommand(cleaned)) return;
    const key = `${lineNo}|${cleaned}|${source}`;
    if (seen.has(key)) return;
    seen.add(key);
    commands.push({ promptFile, promptLine: lineNo, command: cleaned, source });
  };
  const lines = text.split(/\r?\n/);
  let inFence = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNo = index + 1;
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      const trimmed = line.trim();
      if (looksLikeCommand(trimmed)) add(lineNo, trimmed, 'fenced-block');
      continue;
    }
    for (const match of line.matchAll(/`([^`\n]+)`/g)) {
      if (looksLikeCommand(match[1].trim())) add(lineNo, match[1], 'inline-code');
    }
  }
  return commands;
}

function backupCliCommands(root) {
  const file = path.join(root, 'src/backup/cli.ts');
  if (!fs.existsSync(file)) return new Set();
  const text = readText(file);
  const match = text.match(/export type BackupCliCommand\s*=([^;]+);/s);
  if (!match) return new Set();
  return new Set([...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]));
}

function executableAvailable(command) {
  const result = spawnSync(command, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return !result.error && result.status === 0;
}

function validateCommand(root, packageJson, commandRecord, cliCommands) {
  const words = splitShellWords(commandRecord.command);
  const first = words[0];
  const problems = [];
  const notes = [];
  if (first === 'npm') {
    if (words[1] === 'run' && words[2]) {
      if (!packageJson.scripts?.[words[2]]) problems.push(`missing npm script: ${words[2]}`);
    } else if (words[1] === 'test') {
      if (!packageJson.scripts?.test) problems.push('missing npm script: test');
    } else notes.push('npm command form not deeply validated');
  } else if (first === 'node') {
    let cursor = 1;
    if (words[cursor] === '--test') {
      cursor += 1;
      const testFiles = words.slice(cursor).filter((word) => /\.(?:ts|js|mjs|cjs)$/.test(word));
      if (testFiles.length === 0) problems.push('node --test command has no literal test file');
      for (const testFile of testFiles) if (!fs.existsSync(path.join(root, testFile))) problems.push(`missing test file: ${testFile}`);
    } else {
      const script = words[cursor];
      if (!script) problems.push('node command has no script path');
      else if (/^(?:src|scripts|tests|ops)\//.test(script) && !fs.existsSync(path.join(root, script))) problems.push(`missing node entrypoint: ${script}`);
      if (script === 'src/backup/cli.ts') {
        const subcommand = words[cursor + 1];
        if (!subcommand || subcommand.startsWith('--')) problems.push('backup CLI command missing subcommand');
        else if (!cliCommands.has(subcommand)) problems.push(`missing backup CLI subcommand: ${subcommand}`);
      }
    }
  } else if (first === 'rg' || first === 'git') {
    if (!executableAvailable(first)) problems.push(`executable not available on PATH: ${first}`);
  } else if (first === 'npx') {
    notes.push('npx command not deeply validated');
  }
  return { ...commandRecord, words, status: problems.length === 0 ? 'valid' : 'invalid', problems, notes };
}

function loadLinesCache(root) {
  const cache = new Map();
  return (relativePath) => {
    if (!cache.has(relativePath)) {
      try {
        cache.set(relativePath, readText(path.join(root, relativePath)).split(/\r?\n/));
      } catch {
        cache.set(relativePath, null);
      }
    }
    return cache.get(relativePath);
  };
}

function extractSemanticCandidates(context, rawReference) {
  const stopwords = new Set([
    'input', 'output', 'error', 'result', 'results', 'status', 'message', 'reason', 'path', 'paths', 'username', 'execute', 'artifact', 'artifacts',
    'command', 'commands', 'owner', 'backup', 'database', 'exact', 'line', 'lines', 'file', 'files', 'test', 'tests', 'string', 'boolean', 'number',
    'null', 'true', 'false', 'undefined', 'schema', 'audit', 'evidence', 'review', 'prompt', 'implementation', 'migration', 'validation', 'operator',
    'service', 'server', 'client', 'source', 'target', 'payload', 'json', 'sqlite', 'id', 'uuid', 'date', 'time', 'today', 'current', 'new', 'create',
  ]);
  const candidates = new Map();
  const add = (token, weight) => {
    if (!token || token.length < 4 || stopwords.has(token)) return;
    if (/^\d+$/.test(token)) return;
    if (!candidates.has(token) || candidates.get(token) < weight) candidates.set(token, weight);
  };
  for (const spanMatch of context.matchAll(/`([^`\n]+)`/g)) {
    let span = spanMatch[1];
    if (!span || span.includes(rawReference)) continue;
    if (/\.(?:ts|tsx|js|jsx|json|md|sql|html|css|yml|yaml|toml|mjs|cjs)(?::|\b)/.test(span)) continue;
    if (/^(?:npm|node|git|rg)\b/.test(span)) continue;
    if (/^[0-9a-f]{40}$/.test(span)) continue;
    span = span.replace(/[(){}\[\];,<>]/g, ' ');
    for (const match of span.matchAll(/\b[A-Za-z_$][\w$]*(?=\()/g)) add(match[0], 4);
    for (const match of span.matchAll(/\b[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*\b/g)) add(match[0], 3);
    for (const match of span.matchAll(/\b[a-z][a-z0-9]+(?:_[a-z0-9]+)+\b/g)) add(match[0], 3);
  }
  return [...candidates.entries()].map(([token, weight]) => ({ token, weight })).sort((a, b) => b.weight - a.weight || b.token.length - a.token.length);
}

function validateReferences(root, repoIndex, references, groundingCommit, changedSinceGrounding) {
  const getLines = loadLinesCache(root);
  return references.map((reference) => {
    const resolution = resolveReference(root, repoIndex, reference.rawPath, reference.baseDir);
    const result = {
      ...reference,
      resolvedPath: resolution.resolvedPath,
      resolutionStatus: resolution.status,
      matchCount: resolution.matches.length,
      ambiguousMatches: resolution.status === 'unresolved-ambiguous-shorthand' ? resolution.matches.slice(0, 8) : undefined,
      rangeStatus: 'not-applicable',
      semanticStatus: 'not-applicable',
      semanticTokens: [],
      semanticMatches: [],
      stability: 'unknown',
    };
    if (reference.start !== null) {
      const lines = resolution.status === 'exists' || resolution.status === 'exists-shorthand-resolved' || resolution.status === 'exists-contextual-shorthand' ? getLines(resolution.resolvedPath) : null;
      if (!lines) {
        result.rangeStatus = resolution.status === 'missing' ? 'missing-file' : 'not-checkable';
      } else if (reference.start < 1 || reference.end < reference.start || reference.end > lines.length) {
        result.rangeStatus = 'out-of-range';
        result.fileLineCount = lines.length;
      } else {
        result.rangeStatus = 'valid';
        result.fileLineCount = lines.length;
        const padding = reference.end === reference.start ? 5 : 3;
        const from = Math.max(1, reference.start - padding);
        const to = Math.min(lines.length, reference.end + padding);
        const windowText = lines.slice(from - 1, to).join('\n');
        const excerptEnd = reference.openEnded ? reference.start + 12 : reference.end + 2;
        result.targetExcerpt = lines.slice(reference.start - 1, Math.min(lines.length, excerptEnd))
          .map((line, offset) => `${reference.start + offset}: ${line}`)
          .join('\n')
          .slice(0, 900);
        const candidates = extractSemanticCandidates(reference.context, reference.raw);
        result.semanticTokens = candidates.map((candidate) => candidate.token);
        const matches = candidates.filter((candidate) => windowText.includes(candidate.token)).map((candidate) => candidate.token);
        result.semanticMatches = matches;
        if (matches.length > 0) result.semanticStatus = 'pass';
        else if (candidates.length > 0) result.semanticStatus = 'mismatch';
        else result.semanticStatus = 'uncertain';
      }
    }
    if (groundingCommit && changedSinceGrounding) {
      if (resolution.status === 'exists' || resolution.status === 'exists-shorthand-resolved' || resolution.status === 'exists-contextual-shorthand') {
        result.stability = changedSinceGrounding.has(resolution.resolvedPath) ? 'changed-since-grounding' : 'unchanged-since-grounding';
      } else result.stability = 'not-applicable';
    } else if (groundingCommit) result.stability = 'no-grounding-diff';
    return result;
  });
}

function summarize(records, key) {
  const counts = {};
  for (const record of records) counts[record[key]] = (counts[record[key]] ?? 0) + 1;
  return counts;
}

function escapeCell(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function truncate(value, length = 150) {
  return value.length <= length ? value : `${value.slice(0, length - 1)}…`;
}

function countWhere(records, predicate) {
  return records.reduce((count, record) => count + (predicate(record) ? 1 : 0), 0);
}

function writeMatrix(root, outFile, results) {
  const lines = [];
  lines.push('# Lane prompt anchor validation matrix');
  lines.push('');
  lines.push(`Generated by \`ops/lane-prompts-anchor-validation-2026-12/validate-lane-prompt-anchors.mjs\` on ${results.generatedAt}.`);
  lines.push(`Validated HEAD: \`${results.head}\`.`);
  lines.push('');
  lines.push('## Per-prompt machine matrix');
  lines.push('');
  lines.push('| Prompt | Grounding commit | file:line refs | valid ranges | out-of-range | semantic pass | semantic uncertain | semantic mismatch | file-only refs | missing/unresolved refs | commands | invalid commands |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const prompt of results.prompts) {
    const refs = prompt.references;
    const lineRefs = refs.filter((ref) => ref.start !== null);
    const fileOnly = refs.filter((ref) => ref.start === null);
    const missing = countWhere(refs, (ref) => ['missing', 'unresolved-ambiguous-shorthand', 'template-path', 'glob-no-match'].includes(ref.resolutionStatus));
    const invalidCommands = countWhere(prompt.commands, (command) => command.status !== 'valid');
    lines.push(`| ${prompt.file} | ${prompt.groundingCommit ? `\`${prompt.groundingCommit.slice(0, 12)}\`` : '—'} | ${lineRefs.length} | ${countWhere(lineRefs, (ref) => ref.rangeStatus === 'valid')} | ${countWhere(lineRefs, (ref) => ref.rangeStatus === 'out-of-range')} | ${countWhere(lineRefs, (ref) => ref.semanticStatus === 'pass')} | ${countWhere(lineRefs, (ref) => ref.semanticStatus === 'uncertain')} | ${countWhere(lineRefs, (ref) => ref.semanticStatus === 'mismatch')} | ${fileOnly.length} | ${missing} | ${prompt.commands.length} | ${invalidCommands} |`);
  }
  lines.push('');
  lines.push('## Machine findings requiring review');
  lines.push('');
  lines.push('Semantic `mismatch` is a lexical heuristic, not a final stale verdict. It means backticked identifiers in the prompt line were not found in the target line window; each row must be read before being called stale.');
  lines.push('');
  for (const prompt of results.prompts) {
    const findings = [];
    for (const ref of prompt.references) {
      const mechanicalIssue = ['missing', 'unresolved-ambiguous-shorthand', 'template-path', 'glob-no-match'].includes(ref.resolutionStatus) || ref.rangeStatus === 'out-of-range';
      const semanticIssue = ref.semanticStatus === 'mismatch';
      if (!mechanicalIssue && !semanticIssue) continue;
      findings.push({ type: 'reference', ref });
    }
    for (const command of prompt.commands) if (command.status !== 'valid') findings.push({ type: 'command', command });
    if (findings.length === 0) continue;
    lines.push(`### ${prompt.file}`);
    lines.push('');
    lines.push('| Prompt line | Kind | Reference/command | Machine status | Context |');
    lines.push('|---:|---|---|---|---|');
    for (const finding of findings) {
      if (finding.type === 'reference') {
        const ref = finding.ref;
        const status = [ref.resolutionStatus, ref.rangeStatus !== 'not-applicable' ? ref.rangeStatus : null, ref.semanticStatus !== 'not-applicable' ? `semantic-${ref.semanticStatus}` : null].filter(Boolean).join('; ');
        lines.push(`| ${ref.promptLine} | ${ref.kind} | \`${escapeCell(ref.raw)}\` | ${escapeCell(status)} | ${escapeCell(truncate(ref.context, 180))} |`);
      } else {
        const command = finding.command;
        lines.push(`| ${command.promptLine} | command | \`${escapeCell(command.command)}\` | ${escapeCell(command.problems.join('; '))} | — |`);
      }
    }
    lines.push('');
  }
  fs.writeFileSync(outFile, `${lines.join('\n')}\n`);
}

function main() {
  const options = parseArgs(process.argv);
  const root = path.resolve(options.root);
  const promptsDir = path.join(root, options.prompts);
  const outDir = path.join(root, options.out);
  if (!fs.existsSync(promptsDir)) throw new Error(`prompt directory not found: ${options.prompts}`);
  fs.mkdirSync(outDir, { recursive: true });
  const packageJson = JSON.parse(readText(path.join(root, 'package.json')));
  const repoIndex = buildRepoIndex(root);
  const cliCommands = backupCliCommands(root);
  const head = git(root, ['rev-parse', 'HEAD']) ?? 'unknown';
  const promptFiles = fs.readdirSync(promptsDir).filter((name) => name.endsWith('.md')).sort();
  const prompts = [];
  for (const fileName of promptFiles) {
    const relativePrompt = posix(path.join(options.prompts, fileName));
    const text = readText(path.join(promptsDir, fileName));
    const groundingMatch = text.match(/(?:commit(?:\s+basis)?|HEAD)[^\n`]*`([0-9a-f]{40})`/) ?? text.match(/`([0-9a-f]{40})`/);
    const explicitGroundingCommit = groundingMatch?.[1] ?? null;
    let groundingCommit = explicitGroundingCommit;
    let groundingSource = explicitGroundingCommit ? 'explicit' : null;
    if (!groundingCommit) {
      const addedCommit = git(root, ['log', '--diff-filter=A', '--format=%H', '--', relativePrompt])?.split('\n').filter(Boolean).at(-1) ?? null;
      const parentCommit = addedCommit ? git(root, ['rev-parse', `${addedCommit}^`]) : null;
      if (parentCommit) {
        groundingCommit = parentCommit;
        groundingSource = 'inferred-prompt-addition-parent';
      }
    }
    const groundingCommitExists = groundingCommit ? git(root, ['cat-file', '-e', `${groundingCommit}^{commit}`]) !== null : null;
    let changedSinceGrounding = null;
    if (groundingCommit && groundingCommitExists) {
      const diff = git(root, ['diff', '--name-only', groundingCommit, head, '--']) ?? '';
      changedSinceGrounding = new Set(diff.split('\n').filter(Boolean));
    }
    const rawReferences = extractReferences(relativePrompt, text);
    const references = validateReferences(root, repoIndex, rawReferences, groundingCommitExists ? groundingCommit : null, changedSinceGrounding);
    const commands = extractCommands(relativePrompt, text).map((command) => validateCommand(root, packageJson, command, cliCommands));
    prompts.push({
      file: fileName,
      path: relativePrompt,
      groundingCommit,
      explicitGroundingCommit,
      groundingSource,
      groundingCommitExists,
      referenceCounts: {
        total: references.length,
        fileLine: countWhere(references, (ref) => ref.start !== null),
        fileOnly: countWhere(references, (ref) => ref.start === null && ref.kind !== 'directory'),
        directory: countWhere(references, (ref) => ref.kind === 'directory'),
      },
      resolutionCounts: summarize(references, 'resolutionStatus'),
      rangeCounts: summarize(references.filter((ref) => ref.start !== null), 'rangeStatus'),
      semanticCounts: summarize(references.filter((ref) => ref.start !== null), 'semanticStatus'),
      commandCounts: summarize(commands, 'status'),
      references,
      commands,
    });
  }
  const results = {
    generatedAt: new Date().toISOString(),
    root,
    head,
    promptCount: prompts.length,
    validator: 'ops/lane-prompts-anchor-validation-2026-12/validate-lane-prompt-anchors.mjs',
    prompts,
  };
  const jsonOut = path.join(outDir, 'anchor-validation-results.json');
  const matrixOut = path.join(outDir, 'anchor-validation-matrix.md');
  fs.writeFileSync(jsonOut, `${JSON.stringify(results, null, 2)}\n`);
  writeMatrix(root, matrixOut, results);
  const totals = {
    references: prompts.reduce((sum, prompt) => sum + prompt.references.length, 0),
    fileLineReferences: prompts.reduce((sum, prompt) => sum + prompt.referenceCounts.fileLine, 0),
    outOfRange: prompts.reduce((sum, prompt) => sum + countWhere(prompt.references, (ref) => ref.rangeStatus === 'out-of-range'), 0),
    missingOrUnresolved: prompts.reduce((sum, prompt) => sum + countWhere(prompt.references, (ref) => ['missing', 'unresolved-ambiguous-shorthand', 'template-path', 'glob-no-match'].includes(ref.resolutionStatus)), 0),
    semanticMismatch: prompts.reduce((sum, prompt) => sum + countWhere(prompt.references, (ref) => ref.semanticStatus === 'mismatch'), 0),
    commands: prompts.reduce((sum, prompt) => sum + prompt.commands.length, 0),
    invalidCommands: prompts.reduce((sum, prompt) => sum + countWhere(prompt.commands, (command) => command.status !== 'valid'), 0),
  };
  console.log(JSON.stringify({ matrix: posix(path.relative(root, matrixOut)), results: posix(path.relative(root, jsonOut)), ...totals }, null, 2));
}

main();
