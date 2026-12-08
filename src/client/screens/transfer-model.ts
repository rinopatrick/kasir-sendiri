import type { LocationRow, TransferRecord } from '../types';

export function transferLane(transfer: TransferRecord, locations: LocationRow[]): string {
  const name = (id: number) => locations.find((location) => location.id === id)?.name ?? `#${id}`;
  return `${name(transfer.fromLoc)} → ${name(transfer.toLoc)}`;
}

export function transferSubmissionPayload(input: {
  itemId: number;
  fromLoc: number;
  toLoc: number;
  qtyExact: string;
  note?: string;
  idempotencyKey: string;
}): Record<string, unknown> {
  return {
    itemId: input.itemId,
    fromLoc: input.fromLoc,
    toLoc: input.toLoc,
    qtyExact: input.qtyExact,
    ...(input.note === undefined ? {} : { note: input.note }),
    idempotencyKey: input.idempotencyKey,
  };
}
