import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { prepareApplicationRuntime } from '../runtime/environment.ts';
import { runExternalReminderDelivery, type DeliveryRunResult } from './service.ts';
import type { ReminderRecipient } from './store.ts';
import { sendTelegramMessage, telegramSenderFromEnv as telegramSenderFromEnvImpl } from './telegram.ts';

export interface ReminderCliOptions {
  daily: boolean;
  dbPath?: string;
}

export function parseReminderCliArgs(args: readonly string[]): ReminderCliOptions {
  const daily = args.includes('--daily');
  if (!daily) throw new Error('usage requires --daily');
  const dbIndex = args.indexOf('--db');
  if (dbIndex !== -1 && (dbIndex + 1 >= args.length || args[dbIndex + 1].startsWith('--'))) throw new Error('--db requires a path');
  const unknown = args.filter((arg, index) => arg !== '--daily' && arg !== '--db' && (dbIndex === -1 || index !== dbIndex + 1));
  if (unknown.length > 0) throw new Error(`unknown reminder CLI arguments: ${unknown.join(' ')}`);
  return { daily, dbPath: dbIndex === -1 ? undefined : args[dbIndex + 1] };
}

export function telegramSenderFromEnv(
  env: Record<string, string | undefined>,
  adapter: { send: typeof sendTelegramMessage } = { send: sendTelegramMessage },
): ((message: string, recipient: ReminderRecipient) => Promise<void>) | undefined {
  return telegramSenderFromEnvImpl(env, adapter) as ((message: string, recipient: ReminderRecipient) => Promise<void>) | undefined;
}

export interface ReminderCliDatabaseResult {
  exitCode: number;
  summary: DeliveryRunResult;
}

export async function runReminderCliDatabase(db: DatabaseSync, input: {
  now?: Date;
  triggerType: 'scheduled' | 'manual' | 'test';
  sender?: (message: string, recipient: ReminderRecipient) => Promise<void>;
  env?: Record<string, string | undefined>;
}): Promise<ReminderCliDatabaseResult> {
  const sender = input.sender ?? telegramSenderFromEnv(input.env ?? process.env as Record<string, string | undefined>);
  const summary = await runExternalReminderDelivery(db, {
    now: input.now,
    triggerType: input.triggerType,
    ...(sender === undefined ? {} : { sender }),
  });
  return { exitCode: summary.status === 'failed' ? 1 : 0, summary };
}

export async function executeReminderCli(args: readonly string[]): Promise<number> {
  const options = parseReminderCliArgs(args);
  const runtimeEnv = { ...process.env };
  if (options.dbPath !== undefined) {
    runtimeEnv.KASIR_DB = options.dbPath;
    delete runtimeEnv.KASIR_DATA_ROOT;
  }
  const runtime = prepareApplicationRuntime({ env: runtimeEnv });
  const db = runtime.db;
  try {
    const result = await runReminderCliDatabase(db, { triggerType: 'scheduled' });
    console.log(JSON.stringify({
      status: result.summary.status,
      businessDate: result.summary.businessDate,
      documentsCount: result.summary.documentsCount,
      candidatesCount: result.summary.candidatesCount,
      deliveriesCreated: result.summary.deliveriesCreated,
      sentCount: result.summary.sentCount,
      runId: result.summary.runId,
    }));
    return result.exitCode;
  } finally {
    runtime.close();
  }
}

const invokedAsScript = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedAsScript) {
  executeReminderCli(process.argv.slice(2))
    .then((code) => { process.exitCode = code; })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    });
}
