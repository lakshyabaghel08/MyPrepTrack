import { addDays, applicationDayKey, dateFromKey } from './date';

export interface ManualStudyInput {
  date: string;
  time: string | null;
  durationMinutes: number;
  taskName: string;
}

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function parseClockTime(time: string | null): [number, number] | null {
  if (!time) return null;
  const match = TIME_RE.exec(time.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2])];
}

export function composeManualStartedAt(day: string, time: string | null, now: Date = new Date()): string {
  const parsed = parseClockTime(time);
  const hours = parsed ? parsed[0] : (applicationDayKey(now) === day ? now.getHours() : 9);
  const minutes = parsed ? parsed[1] : (applicationDayKey(now) === day ? now.getMinutes() : 0);

  const build = (key: string): Date => {
    const d = dateFromKey(key);
    d.setHours(hours, minutes, 0, 0);
    return d;
  };
  const candidate = build(day);
  return (applicationDayKey(candidate) === day ? candidate : build(addDays(day, 1))).toISOString();
}

export function manualLogApplicationDay(day: string, time: string | null, now: Date = new Date()): string {
  return applicationDayKey(new Date(composeManualStartedAt(day, time, now)));
}
