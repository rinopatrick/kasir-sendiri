import { profileDatabaseFile } from './profile.ts';

function usage(): string {
  return [
    'Usage: node ops/cutoff-profile-2026-12/run.ts <sqlite-copy-path> [--reference-now ISO] [--scratch-root PATH]',
    '',
    'Reads the SQLite copy with node:sqlite readOnly=true and writes aggregate-only JSON to stdout.',
    'When --reference-now is omitted, the reference is the next UTC midnight after the newest known business timestamp.',
  ].join('\n');
}

function parseArgs(argv: readonly string[]): { inputPath: string; referenceNow?: string; scratchRoot?: string } {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    throw new Error(usage());
  }
  const positional: string[] = [];
  let referenceNow: string | undefined;
  let scratchRoot: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--reference-now') {
      referenceNow = argv[index + 1];
      index += 1;
      if (referenceNow === undefined) throw new Error('--reference-now requires an ISO timestamp');
    } else if (arg === '--scratch-root') {
      scratchRoot = argv[index + 1];
      index += 1;
      if (scratchRoot === undefined) throw new Error('--scratch-root requires a path');
    } else if (arg.startsWith('--')) {
      throw new Error(`unknown option: ${arg}\n${usage()}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) throw new Error(`exactly one SQLite copy path is required\n${usage()}`);
  return {
    inputPath: positional[0],
    ...(referenceNow === undefined ? {} : { referenceNow }),
    ...(scratchRoot === undefined ? {} : { scratchRoot }),
  };
}

try {
  const args = parseArgs(process.argv.slice(2));
  const report = profileDatabaseFile(args.inputPath, {
    ...(args.referenceNow === undefined ? {} : { referenceNow: args.referenceNow }),
    ...(args.scratchRoot === undefined ? {} : { scratchRoot: args.scratchRoot }),
  });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
