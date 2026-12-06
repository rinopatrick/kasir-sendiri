import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { parseReminderCliArgs, runReminderCliDatabase, telegramSenderFromEnv } from '../src/receivable-reminders/cli.ts';
import { sendTelegramMessage } from '../src/receivable-reminders/telegram.ts';

function jsonResponse(status: number, payload: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

test('telegram adapter posts exact sendMessage payload without exposing token in errors', async () => {
  const calls: Array<{ url: string; body: any }> = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return jsonResponse(200, { ok: true, result: { message_id: 42 } });
  };
  const result = await sendTelegramMessage({ token: 'secret-token', chatId: '123', text: 'halo' }, fetchImpl as typeof fetch);
  assert.equal(result.messageId, 42);
  assert.match(calls[0].url, /api\.telegram\.org\/botsecret-token\/sendMessage$/);
  assert.deepEqual(calls[0].body, { chat_id: '123', text: 'halo', disable_web_page_preview: true });

  const failingFetch = async () => jsonResponse(200, { ok: false, description: 'chat not found' });
  await assert.rejects(
    sendTelegramMessage({ token: 'secret-token', chatId: '123', text: 'halo' }, failingFetch as typeof fetch),
    (error: unknown) => error instanceof Error && error.message.includes('chat not found') && !error.message.includes('secret-token'),
  );
});

test('CLI parser requires --daily and resolves db path with a safe default', () => {
  assert.deepEqual(parseReminderCliArgs(['--daily']), { daily: true, dbPath: 'artifacts/kasir-sendiri.db' });
  assert.deepEqual(parseReminderCliArgs(['--daily', '--db', 'x.db']), { daily: true, dbPath: 'x.db' });
  assert.throws(() => parseReminderCliArgs([]), /--daily/);
  assert.throws(() => parseReminderCliArgs(['--daily', '--db']), /--db/);
});

test('CLI database run exits successfully with no_source when receivables contract is absent', async () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const result = await runReminderCliDatabase(db, { now: new Date('2026-12-06T00:00:00Z'), triggerType: 'scheduled' });
  assert.equal(result.exitCode, 0);
  assert.equal(result.summary.status, 'no_source');
  assert.equal(result.summary.businessDate, '2026-12-06');
});

test('CLI telegram sender is absent without env token and sends through recipient chat id when present', async () => {
  assert.equal(telegramSenderFromEnv({}), undefined);
  const sent: Array<{ token: string; chatId: string; text: string }> = [];
  const sender = telegramSenderFromEnv({ KASIR_PIUTANG_TELEGRAM_BOT_TOKEN: 'token' }, {
    send: async (input) => { sent.push(input); return { messageId: 1 }; },
  });
  assert.ok(sender);
  await sender('pesan', { telegramChatId: 'chat-1' } as any);
  assert.deepEqual(sent, [{ token: 'token', chatId: 'chat-1', text: 'pesan' }]);
});
