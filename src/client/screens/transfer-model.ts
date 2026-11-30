import type { LocationRow, TransferDocument, TransferStatus } from '../types';

export function nextTransferAction(status: TransferStatus): 'send' | 'receive' | null {
  if (status === 'draft') return 'send';
  if (status === 'dikirim') return 'receive';
  return null;
}
export function transferLane(transfer: TransferDocument, locations: LocationRow[]): string {
  const name = (id: number) => locations.find((location) => location.id === id)?.name ?? `#${id}`;
  return `${name(transfer.fromLoc)} → ${name(transfer.toLoc)}`;
}
