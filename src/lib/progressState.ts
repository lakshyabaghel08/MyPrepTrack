import type { ItemProgress, ItemStatus } from '../types';

export const PROGRESS_STATES: ItemStatus[] = ['not_started', 'in_progress', 'completed'];

export const PROGRESS_LABEL: Record<ItemStatus, string> = {
  not_started: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export function displayedProgressStatus(stored: ItemStatus | null | undefined, derived: ItemStatus): ItemStatus {
  if (derived !== 'not_started') return normalizeItemStatus(derived);
  return normalizeItemStatus(stored);
}

export function nextProgressState(status: ItemStatus | undefined): ItemStatus {
  if (status === 'not_started') return 'in_progress';
  if (status === 'in_progress') return 'completed';
  return 'not_started';
}

export function normalizeItemStatus(value: unknown): ItemStatus {
  if (value === true || value === 'completed' || value === 'complete' || value === 'done') return 'completed';
  if (value === 'in_progress' || value === 'partial' || value === 'started') return 'in_progress';
  if (value === false || value === 'todo' || value === 'not_started' || value == null) return 'not_started';
  return 'not_started';
}

export function migrateProgress(progress: Record<string, ItemProgress> | undefined): Record<string, ItemProgress> {
  const out: Record<string, ItemProgress> = {};
  for (const [itemId, record] of Object.entries(progress ?? {})) {
    if (!record || typeof record !== 'object') continue;
    out[itemId] = { ...record, status: normalizeItemStatus(record.status) };
  }
  return out;
}
