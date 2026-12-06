export interface TelegramSendInput {
  token: string;
  chatId: string;
  text: string;
}

export interface TelegramSendResult {
  messageId: number | null;
}

export async function sendTelegramMessage(
  input: TelegramSendInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TelegramSendResult> {
  if (!input.token.trim()) throw new Error('telegram bot token is required');
  if (!input.chatId.trim()) throw new Error('telegram chat id is required');
  if (!input.text.trim()) throw new Error('telegram message text is required');
  const response = await fetchImpl(`https://api.telegram.org/bot${input.token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: input.chatId,
      text: input.text,
      disable_web_page_preview: true,
    }),
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const body = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {};
  if (!response.ok) {
    const description = typeof body.description === 'string' ? body.description : `HTTP ${response.status}`;
    throw new Error(`telegram sendMessage failed: ${description}`);
  }
  if (body.ok !== true) {
    const description = typeof body.description === 'string' ? body.description : 'Telegram API returned ok=false';
    throw new Error(`telegram sendMessage failed: ${description}`);
  }
  const result = typeof body.result === 'object' && body.result !== null ? body.result as Record<string, unknown> : {};
  return { messageId: typeof result.message_id === 'number' ? result.message_id : null };
}

export function telegramSenderFromEnv(
  env: Record<string, string | undefined>,
  adapter: { send: typeof sendTelegramMessage } = { send: sendTelegramMessage },
): ((message: string, recipient: { telegramChatId: string | null }) => Promise<void>) | undefined {
  const token = env.KASIR_PIUTANG_TELEGRAM_BOT_TOKEN;
  if (!token?.trim()) return undefined;
  return async (message, recipient) => {
    if (!recipient.telegramChatId) throw new Error('recipient has no telegram chat id');
    await adapter.send({ token, chatId: recipient.telegramChatId, text: message });
  };
}
