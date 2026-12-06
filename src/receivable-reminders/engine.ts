import type {
  DigestInput,
  DigestItem,
  ReminderBucket,
  ReminderDigest,
  ReminderPrivacyMode,
} from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new TypeError('date must use YYYY-MM-DD');
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function dayDifference(left: string, right: string): number {
  return Math.round((utcDay(left) - utcDay(right)) / DAY_MS);
}

export function bucketForDate(dueDate: string, businessDate: string): ReminderBucket | 'none' {
  const delta = dayDifference(dueDate, businessDate);
  if (delta === 7) return 'h7';
  if (delta === 1) return 'h1';
  if (delta === 0) return 'due_today';
  if (delta < 0) return 'overdue';
  return 'none';
}

function zonedParts(instant: Date, timezone: string): Intl.DateTimeFormatPart[] {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(instant);
}

function partValue(parts: Intl.DateTimeFormatPart[], type: string): string {
  const value = parts.find((part) => part.type === type)?.value;
  if (value === undefined) throw new TypeError(`missing ${type} in zoned date`);
  return value === '24' && type === 'hour' ? '00' : value;
}

export function businessDateAndTime(instant: Date, timezone: string): { businessDate: string; time: string } {
  const parts = zonedParts(instant, timezone);
  return {
    businessDate: `${partValue(parts, 'year')}-${partValue(parts, 'month')}-${partValue(parts, 'day')}`,
    time: `${partValue(parts, 'hour')}:${partValue(parts, 'minute')}`,
  };
}

function enabled(config: DigestInput['config'], bucket: ReminderBucket): boolean {
  if (bucket === 'h7') return config.h7Enabled;
  if (bucket === 'h1') return config.h1Enabled;
  if (bucket === 'due_today') return config.dueTodayEnabled;
  return config.overdueEnabled;
}

function isSnoozed(input: DigestInput, item: DigestItem): boolean {
  return (input.snoozes ?? []).some((snooze) =>
    snooze.snoozedUntil >= input.businessDate
    && ((snooze.targetType === 'invoice' && snooze.targetId === item.invoiceId)
      || (snooze.targetType === 'customer' && snooze.targetId === item.customerId)));
}

function emptyBuckets(): ReminderDigest['buckets'] {
  return {
    h7: { count: 0, amount: 0 },
    h1: { count: 0, amount: 0 },
    due_today: { count: 0, amount: 0 },
    overdue: { count: 0, amount: 0 },
  };
}

export function buildDigest(input: DigestInput): ReminderDigest {
  const allowedLocations = input.locationIds === undefined ? null : new Set(input.locationIds);
  const items: DigestItem[] = [];
  for (const source of input.items) {
    if (source.outstandingAmount <= 0) continue;
    if (source.status === 'void' || source.status === 'cancelled') continue;
    if (allowedLocations !== null && !allowedLocations.has(source.locationId)) continue;
    const bucket = bucketForDate(source.dueDate, input.businessDate);
    if (bucket === 'none' || !enabled(input.config, bucket)) continue;
    const daysUntilDue = Math.max(0, dayDifference(source.dueDate, input.businessDate));
    const daysOverdue = Math.max(0, dayDifference(input.businessDate, source.dueDate));
    const item = { ...source, bucket, daysUntilDue, daysOverdue };
    if (!isSnoozed(input, item)) items.push(item);
  }

  const buckets = emptyBuckets();
  for (const item of items) {
    buckets[item.bucket].count += 1;
    buckets[item.bucket].amount += item.outstandingAmount;
  }

  const customers = new Map<string, {
    customerId: string;
    customerName: string;
    documentCount: number;
    amount: number;
    oldestOverdueDays: number;
  }>();
  for (const item of items) {
    if (item.bucket !== 'overdue') continue;
    const current = customers.get(item.customerId) ?? {
      customerId: item.customerId,
      customerName: item.customerName,
      documentCount: 0,
      amount: 0,
      oldestOverdueDays: 0,
    };
    current.documentCount += 1;
    current.amount += item.outstandingAmount;
    current.oldestOverdueDays = Math.max(current.oldestOverdueDays, item.daysOverdue);
    customers.set(item.customerId, current);
  }
  const priorityCustomers = [...customers.values()]
    .filter((customer) => customer.oldestOverdueDays > 0)
    .sort((left, right) => right.amount - left.amount || right.oldestOverdueDays - left.oldestOverdueDays || left.customerName.localeCompare(right.customerName))
    .slice(0, 3);

  return {
    sourceStatus: 'available',
    businessDate: input.businessDate,
    generatedAt: input.generatedAt,
    timezone: input.timezone,
    buckets,
    totalCount: items.length,
    totalAmount: items.reduce((sum, item) => sum + item.outstandingAmount, 0),
    items,
    priorityCustomers,
  };
}

function formatIdr(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatDateId(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function bucketLine(label: string, bucket: { count: number; amount: number }): string {
  return `${label}: ${bucket.count} dokumen • ${formatIdr(bucket.amount)}`;
}

export function renderDigestMessage(digest: ReminderDigest, mode: ReminderPrivacyMode): string {
  const { time } = businessDateAndTime(digest.generatedAt, digest.timezone);
  const lines = [
    `Piutang per data aplikasi pukul ${time} — ${formatDateId(digest.businessDate)}`,
    bucketLine('H-7', digest.buckets.h7),
    bucketLine('H-1', digest.buckets.h1),
    bucketLine('Jatuh tempo hari ini', digest.buckets.due_today),
    bucketLine('Overdue', digest.buckets.overdue),
  ];
  const priority = digest.priorityCustomers[0];
  if (priority) {
    lines.push(`Prioritas: ${priority.customerName} (${priority.documentCount} dok, ${formatIdr(priority.amount)}, overdue ${priority.oldestOverdueDays} hari)`);
  }
  if (mode === 'detail') {
    for (const item of digest.items) {
      const timing = item.bucket === 'overdue' ? `overdue ${item.daysOverdue} hari` : `jatuh tempo ${formatDateId(item.dueDate)}`;
      lines.push(`${item.invoiceId} • ${item.customerName} • ${timing} • sisa ${formatIdr(item.outstandingAmount)}`);
    }
  }
  lines.push('[Buka Piutang] [Catat Pembayaran] [Tindaklanjuti]');
  return lines.join('\n');
}
