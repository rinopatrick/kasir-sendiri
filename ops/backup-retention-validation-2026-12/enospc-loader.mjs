import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const wrapper = pathToFileURL(join(process.cwd(), 'ops/backup-retention-validation-2026-12/fs-enospc-wrapper.mjs')).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'node:fs' && process.env.KASIR_ENOSPC_TARGET) {
    return { url: wrapper, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
