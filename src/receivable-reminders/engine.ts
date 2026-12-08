import { parseMoneyMinorString } from '../lib/exact-values.ts';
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
    h7: { count: 0, amountMinor: '0' },
    h1: { count: 0, amountMinor: '0' },
    due_today: { count: 0, amountMinor: '0' },
    overdue: { count: 0, amountMinor: '0' },
  };
}

function exactMinorUnits(value: string, label: string): bigint {
  const units = parseMoneyMinorString(value).units;
  if (units < 0n) throw new TypeError(`${label} must not be negative`);
  return units;
}

function compareBigint(left: bigint, right: bigint): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function buildDigest(input: DigestInput): ReminderDigest {
  const allowedLocations = input.locationIds === undefined ? null : new Set(input.locationIds);
  const entries: Array<{ item: DigestItem; outstandingMinor: bigint }> = [];
  for (const source of input.items) {
    const outstandingMinor = exactMinorUnits(source.outstandingAmountMinor, `outstandingAmountMinor for ${source.invoiceId}`);
    if (outstandingMinor <= 0n) continue;
    if (source.status === 'void' || source.status === 'cancelled') continue;
    if (allowedLocations !== null && !allowedLocations.has(source.locationId)) continue;
    const bucket = bucketForDate(source.dueDate, input.businessDate);
    if (bucket === 'none' || !enabled(input.config, bucket)) continue;
    const daysUntilDue = Math.max(0, dayDifference(source.dueDate, input.businessDate));
    const daysOverdue = Math.max(0, dayDifference(input.businessDate, source.dueDate));
    const item = { ...source, bucket, daysUntilDue, daysOverdue };
    if (!isSnoozed(input, item)) entries.push({ item, outstandingMinor });
  }

  const bucketTotals: Record<ReminderBucket, bigint> = { h7: 0n, h1: 0n, due_today: 0n, overdue: 0n };
  const bucketCounts: Record<ReminderBucket, number> = { h7: 0, h1: 0, due_today: 0, overdue: 0 };
  for (const entry of entries) {
    bucketCounts[entry.item.bucket] += 1;
    bucketTotals[entry.item.bucket] += entry.outstandingMinor;
  }

  const customers = new Map<string, {
    customerId: string;
    customerName: string;
    documentCount: number;
    amountMinor: bigint;
    oldestOverdueDays: number;
  }>();
  for (const entry of entries) {
    const item = entry.item;
    if (item.bucket !== 'overdue') continue;
    const current = customers.get(item.customerId) ?? {
      customerId: item.customerId,
      customerName: item.customerName,
      documentCount: 0,
      amountMinor: 0n,
      oldestOverdueDays: 0,
    };
    current.documentCount += 1;
    current.amountMinor += entry.outstandingMinor;
    current.oldestOverdueDays = Math.max(current.oldestOverdueDays, item.daysOverdue);
    customers.set(item.customerId, current);
  }
  const priorityCustomers = [...customers.values()]
    .filter((customer) => customer.oldestOverdueDays > 0)
    .sort((left, right) => compareBigint(right.amountMinor, left.amountMinor) || right.oldestOverdueDays - left.oldestOverdueDays || left.customerName.localeCompare(right.customerName))
    .slice(0, 3)
    .map((customer) => ({ ...customer, amountMinor: customer.amountMinor.toString(10) }));

  const buckets = emptyBuckets();
  for (const bucket of ['h7', 'h1', 'due_today', 'overdue'] as const) {
    buckets[bucket] = { count: bucketCounts[bucket], amountMinor: bucketTotals[bucket].toString(10) };
  }
  const totalMinor = entries.reduce((sum, entry) => sum + entry.outstandingMinor, 0n);
  return {
    sourceStatus: 'available',
    businessDate: input.businessDate,
    generatedAt: input.generatedAt,
    timezone: input.timezone,
    buckets,
    totalCount: entries.length,
    totalAmountMinor: totalMinor.toString(10),
    items: entries.map((entry) => entry.item),
    priorityCustomers,
  };
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatIdrMinor(minor: string): string {
  const units = parseMoneyMinorString(minor).units;
  const negative = units < 0n;
  const absolute = negative ? -units : units;
  const whole = absolute / 100n;
  const sen = absolute % 100n;
  const decimals = sen === 0n ? '' : `,${sen.toString().padStart(2, '0')}`;
  return `${negative ? '-' : ''}Rp${groupThousands(whole.toString(10))}${decimals}`;
}

function formatDateId(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function bucketLine(label: string, bucket: { count: number; amountMinor: string }): string {
  return `${label}: ${bucket.count} dokumen • ${formatIdrMinor(bucket.amountMinor)}`;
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
    lines.push(`Prioritas: ${priority.customerName} (${priority.documentCount} dok, ${formatIdrMinor(priority.amountMinor)}, overdue ${priority.oldestOverdueDays} hari)`);
  }
  if (mode === 'detail') {
    for (const item of digest.items) {
      const timing = item.bucket === 'overdue' ? `overdue ${item.daysOverdue} hari` : `jatuh tempo ${formatDateId(item.dueDate)}`;
      lines.push(`${item.invoiceId} • ${item.customerName} • ${timing} • sisa ${formatIdrMinor(item.outstandingAmountMinor)}`);
    }
  }
  lines.push('[Buka Piutang] [Tindaklanjuti]');
  return lines.join('\n');
}
