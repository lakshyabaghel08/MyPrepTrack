import type { AttemptOutcome, PracticeAttempt, PracticeConfidence, PracticeExamId, PracticeRevision, PracticeSettings, QuestionIndexMeta } from '../types';
import { addDays, todayKey } from '../lib/date';
import { clamp, round } from '../lib/id';
import { DEFAULT_PRACTICE_SETTINGS, IDB_STORES, REVISION_HISTORY_CAP } from './constants';
import { idbGet, idbGetAll, idbPut, idbPutMany, idbRemove } from './idb';

function stateForLevel(level: number): PracticeRevision['state'] {
  if (level <= 1) return 'learning';
  if (level <= 3) return 'review';
  return 'mastered';
}

export function computeQuestionSchedule({
  prev = null,
  outcome,
  confidence = null,
  timeSpentSec = null,
  now = new Date(),
  settings = DEFAULT_PRACTICE_SETTINGS,
}: {
  prev?: PracticeRevision | null;
  outcome: AttemptOutcome;
  confidence?: PracticeConfidence | null;
  timeSpentSec?: number | null;
  now?: Date;
  settings?: PracticeSettings;
}) {
  const cfg = settings.revision;
  const intervals = cfg.intervals || { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30, 6: 60 };
  const levels = Object.keys(intervals).map(Number).sort((a, b) => a - b);
  const maxLevel = levels[levels.length - 1] ?? 6;
  const prevLevel = Number(prev?.level) || 0;
  const prevEase = Number(prev?.ease) || 1;
  const prevStreak = Number(prev?.streak) || 0;
  const prevLapses = Number(prev?.lapses) || 0;

  let level = prevLevel || 1;
  let ease = prevEase;
  let streak = prevStreak;
  let lapses = prevLapses;
  const reasons: string[] = [];
  let multiplier = 1;

  if (outcome === 'correct') {
    const effConfidence = confidence ?? 'confident';
    if (effConfidence === 'guessed') {
      level = Math.max(1, cfg.hardResetTo || 1);
      ease = clamp(round(ease * 0.9, 3), 0.5, 1.6);
      streak = Math.max(0, prevStreak - 1);
      reasons.push('Answered correctly but marked as guessed', `reset to level ${level}`);
      multiplier = cfg.guessMultiplier ?? 0.5;
    } else if (effConfidence === 'unsure') {
      level = clamp(Math.max(1, prevLevel || 1), 1, maxLevel);
      multiplier = cfg.uncertainMultiplier ?? 0.6;
      streak = Math.max(1, prevStreak);
      reasons.push('Answered correctly but marked unsure', `interval shortened to return sooner`);
    } else {
      streak = prevStreak + 1;
      level = clamp((prevLevel || 0) + 1, 1, maxLevel);
      ease = clamp(round(ease * 1.05, 3), 0.5, 1.6);
      reasons.push(confidence === 'confident' ? 'Answered correctly and confident' : 'Answered correctly (auto-confident)', `extended to level ${level}/${maxLevel}`);
    }
    if (timeSpentSec !== null && Number.isFinite(timeSpentSec) && timeSpentSec > (cfg.slowAnswerSeconds ?? 120)) {
      multiplier *= 0.75;
      reasons.push(`took ${Math.round(timeSpentSec)}s (> ${cfg.slowAnswerSeconds}s), shortened by 25%`);
    }
  } else if (outcome === 'incorrect' || (outcome === 'unanswered' && cfg.unansweredIsMiss !== false)) {
    lapses = prevLapses + 1;
    streak = 0;
    level = clamp(cfg.hardResetTo || 1, 1, maxLevel);
    ease = clamp(round(ease * 0.85, 3), 0.5, 1.6);
    reasons.push(outcome === 'unanswered' ? 'Left unanswered' : 'Answered incorrectly', `scheduled soon (level ${level})`);
  } else {
    level = Math.max(1, prevLevel || 1);
    reasons.push(outcome === 'unanswered' ? 'Left unanswered (not treated as miss)' : 'Unscored attempt', `kept at level ${level}`);
  }

  const baseDays = intervals[level] ?? intervals[maxLevel] ?? 1;
  const today = todayKey(now);
  let days = clamp(Math.round(baseDays * ease * multiplier), cfg.minIntervalDays ?? 1, cfg.maxIntervalDays ?? 35);
  let nextDue = addDays(today, days);
  const examDate = cfg.examDate === undefined ? '2027-02-07' : cfg.examDate;
  if (examDate) {
    const cutoff = addDays(examDate, -3);
    if (cutoff > today && nextDue > cutoff) {
      nextDue = cutoff;
      const diffMs = new Date(`${cutoff}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime();
      days = Math.max(1, Math.round(diffMs / 86400000));
    }
  }

  return {
    level,
    ease: round(ease, 3),
    streak,
    lapses,
    interval_days: days,
    next_due: nextDue,
    state: stateForLevel(level),
    reason: reasons.join('; ') + '.',
    basis: {
      outcome,
      confidence: outcome === 'incorrect' ? null : (confidence ?? (outcome === 'correct' ? 'confident' : null)),
      previous_level: prevLevel,
      new_level: level,
      base_days: baseDays,
      ease: round(ease, 3),
      multiplier: round(multiplier, 3),
      time_spent_sec: timeSpentSec !== null && Number.isFinite(timeSpentSec) ? Math.round(timeSpentSec) : null,
    },
  };
}

export async function applyAttemptToQuestionSchedule(
  attempt: PracticeAttempt,
  meta?: QuestionIndexMeta | null,
  settings: PracticeSettings = DEFAULT_PRACTICE_SETTINGS,
): Promise<PracticeRevision> {
  const existing = await idbGet<PracticeRevision>(IDB_STORES.REVISION, attempt.question_id);
  const sched = computeQuestionSchedule({
    prev: existing || null,
    outcome: attempt.outcome,
    confidence: attempt.confidence,
    timeSpentSec: attempt.time_spent_ms ? attempt.time_spent_ms / 1000 : null,
    settings,
  });
  const historyEntry = {
    at: attempt.created_at,
    outcome: attempt.outcome,
    confidence: attempt.confidence || null,
    interval_days: sched.interval_days,
    next_due: sched.next_due,
    reason: sched.reason,
    test_id: attempt.test_id,
  };
  const record: PracticeRevision = {
    question_id: attempt.question_id,
    exam_track: attempt.exam_track || meta?.exam_track || 'mppsc',
    subject: meta?.subject || attempt.subject || null,
    topic: meta?.topic || attempt.topic || null,
    subtopic: meta?.subtopic || attempt.subtopic || null,
    paper_id: meta?.paper_id || attempt.paper_id || null,
    state: sched.state,
    level: sched.level,
    ease: sched.ease,
    streak: sched.streak,
    lapses: sched.lapses,
    interval_days: sched.interval_days,
    next_due: sched.next_due,
    reason: sched.reason,
    basis: sched.basis,
    last_result: {
      outcome: attempt.outcome,
      confidence: attempt.confidence || null,
      time_spent_ms: attempt.time_spent_ms || 0,
      at: attempt.created_at,
      test_id: attempt.test_id,
    },
    history: [...(existing?.history || []).slice(-(REVISION_HISTORY_CAP - 1)), historyEntry],
    manual_override: false,
    created_at: existing?.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    added_by: existing?.added_by || 'attempt',
  };
  await idbPut(IDB_STORES.REVISION, record);
  return record;
}

export async function ensureQuestionRevision(questionId: string, meta?: QuestionIndexMeta | null, dueDays = 1): Promise<PracticeRevision> {
  const existing = await idbGet<PracticeRevision>(IDB_STORES.REVISION, questionId);
  if (existing) return existing;
  const now = new Date().toISOString();
  const record: PracticeRevision = {
    question_id: questionId,
    exam_track: meta?.exam_track || 'mppsc',
    subject: meta?.subject || null,
    topic: meta?.topic || null,
    subtopic: meta?.subtopic || null,
    paper_id: meta?.paper_id || null,
    state: 'new',
    level: 1,
    ease: 1,
    streak: 0,
    lapses: 0,
    interval_days: dueDays,
    next_due: addDays(todayKey(), dueDays),
    reason: 'Added manually to the revision queue.',
    basis: { outcome: null, added_manually: true },
    last_result: null,
    history: [],
    manual_override: true,
    created_at: now,
    updated_at: now,
    added_by: 'manual',
  };
  await idbPut(IDB_STORES.REVISION, record);
  return record;
}

export async function rescheduleQuestionRevision(questionId: string, dateKey: string, note = ''): Promise<PracticeRevision | null> {
  const existing = await idbGet<PracticeRevision>(IDB_STORES.REVISION, questionId);
  if (!existing) return null;
  const days = Math.max(0, Math.round((new Date(`${dateKey}T00:00:00`).getTime() - new Date(`${todayKey()}T00:00:00`).getTime()) / 86400000));
  const updated: PracticeRevision = {
    ...existing,
    next_due: dateKey,
    interval_days: days,
    reason: `Rescheduled to ${dateKey}${note ? ` — ${note}` : ''}.`,
    manual_override: true,
    last_override: { at: new Date().toISOString(), days, note },
    history: [...(existing.history || []).slice(-(REVISION_HISTORY_CAP - 1)), { at: new Date().toISOString(), outcome: 'manual_reschedule', interval_days: days, next_due: dateKey, reason: note || 'manual' }],
    updated_at: new Date().toISOString(),
  };
  await idbPut(IDB_STORES.REVISION, updated);
  return updated;
}

export async function removeQuestionRevision(questionId: string): Promise<void> {
  await idbRemove(IDB_STORES.REVISION, questionId);
}

export async function listQuestionRevisions(examTrack?: PracticeExamId): Promise<PracticeRevision[]> {
  const rows = await idbGetAll<PracticeRevision>(IDB_STORES.REVISION);
  return examTrack ? rows.filter((r) => (r.exam_track || 'mppsc') === examTrack) : rows;
}

export function bucketiseQuestionRevisions(records: PracticeRevision[], today = todayKey()) {
  const overdue: PracticeRevision[] = [];
  const dueToday: PracticeRevision[] = [];
  const upcoming: PracticeRevision[] = [];
  for (const r of records) {
    if (!r.next_due) continue;
    if (r.next_due < today) overdue.push(r);
    else if (r.next_due === today) dueToday.push(r);
    else upcoming.push(r);
  }
  overdue.sort((a, b) => a.next_due.localeCompare(b.next_due));
  upcoming.sort((a, b) => a.next_due.localeCompare(b.next_due));
  return { overdue, dueToday, upcoming };
}

function duePriorityScore(r: PracticeRevision): number {
  const out = r.last_result?.outcome;
  const conf = r.last_result?.confidence;
  if (out === 'incorrect') return 0;
  if (out === 'unanswered') return 1;
  if (conf === 'guessed') return 2;
  if (conf === 'unsure') return 3;
  return 4;
}

/** Sort due items: wrong/lapsed first, then guessed/unsure, then most lapses, then oldest due date. */
export function prioritiseDueRevisions(records: PracticeRevision[]): PracticeRevision[] {
  return [...records].sort((a, b) => {
    const pa = duePriorityScore(a);
    const pb = duePriorityScore(b);
    if (pa !== pb) return pa - pb;
    if ((b.lapses || 0) !== (a.lapses || 0)) return (b.lapses || 0) - (a.lapses || 0);
    return a.next_due.localeCompare(b.next_due);
  });
}

/**
 * Keep `dailyCap` highest-priority due questions for today and spread excess overdue/due
 * backlog evenly across the days remaining before `examDate` (stopping 3 days prior).
 */
export async function rebalanceOverdueRevisions(
  records: PracticeRevision[],
  examDate = '2027-02-07',
  dailyCap = 30,
  today = todayKey(),
): Promise<number> {
  const buckets = bucketiseQuestionRevisions(records, today);
  const due = prioritiseDueRevisions([...buckets.overdue, ...buckets.dueToday]);
  if (due.length <= dailyCap) return 0;

  const cutoff = addDays(examDate, -3);
  const tomorrow = addDays(today, 1);
  const endDay = cutoff > tomorrow ? cutoff : tomorrow;
  const spanDays = Math.max(
    1,
    Math.round((new Date(`${endDay}T00:00:00`).getTime() - new Date(`${tomorrow}T00:00:00`).getTime()) / 86400000) + 1,
  );

  const excess = due.slice(dailyCap);
  const nowIso = new Date().toISOString();
  const updated: PracticeRevision[] = excess.map((r, i) => {
    const offset = Math.floor((i * spanDays) / excess.length);
    const nextDue = addDays(tomorrow, Math.min(spanDays - 1, offset));
    return {
      ...r,
      next_due: nextDue,
      manual_override: true,
      reason: `Backlog spread across ${spanDays}d window before ${examDate}.`,
      updated_at: nowIso,
    };
  });
  await idbPutMany(IDB_STORES.REVISION, updated);
  return updated.length;
}
