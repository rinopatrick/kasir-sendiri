export type ReminderBucket = 'h7' | 'h1' | 'due_today' | 'overdue';
export type ReminderPrivacyMode = 'ringkas' | 'detail';
export type ReminderSourceStatus = 'available' | 'unavailable';

export interface ReceivableOpenItem {
  invoiceId: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  contactName: string | null;
  contactPhone: string | null;
  locationId: number;
  documentDate: string;
  dueDate: string;
  originalAmountMinor: string | null;
  originalAmountUnknown: boolean;
  outstandingAmountMinor: string;
  status: string;
}

export interface ReminderConfigValues {
  h7Enabled: boolean;
  h1Enabled: boolean;
  dueTodayEnabled: boolean;
  overdueEnabled: boolean;
  privacyMode: ReminderPrivacyMode;
}

export interface ReminderSnoozeInput {
  targetType: 'invoice' | 'customer';
  targetId: string;
  snoozedUntil: string;
}

export interface DigestInput {
  items: readonly ReceivableOpenItem[];
  businessDate: string;
  generatedAt: Date;
  timezone: string;
  config: ReminderConfigValues;
  locationIds?: readonly number[];
  snoozes?: readonly ReminderSnoozeInput[];
}

export interface DigestItem extends ReceivableOpenItem {
  bucket: ReminderBucket;
  daysUntilDue: number;
  daysOverdue: number;
}

export interface ReminderDigest {
  sourceStatus: ReminderSourceStatus;
  businessDate: string;
  generatedAt: Date;
  timezone: string;
  buckets: Record<ReminderBucket, { count: number; amountMinor: string }>;
  totalCount: number;
  totalAmountMinor: string;
  items: DigestItem[];
  priorityCustomers: Array<{
    customerId: string;
    customerName: string;
    documentCount: number;
    amountMinor: string;
    oldestOverdueDays: number;
  }>;
}
