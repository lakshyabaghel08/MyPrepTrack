import type {
  BankQuestion,
  PracticeAttempt,
  PracticeExamId,
  PracticeMistake,
  PracticeRevision,
  PracticeSettings,
  PracticeTest,
  QuestionIndexMeta,
  TestResult,
} from '../types';
import { uid } from '../lib/id';
import { DEFAULT_PRACTICE_SETTINGS, IDB_STORES } from './constants';
import { idbCountByIndex, idbGet, idbGetAll, idbGetByIndex, idbPut, idbPutMany, idbRemove } from './idb';
import { applyAttemptToQuestionSchedule, removeQuestionRevision } from './revision';

export const attemptId = (testId: string, questionId: string) => `${testId}::${questionId}`;
export const mistakeKey = (questionId: string, type: string) => `${questionId}::${type}`;

export async function recordPracticeAttempts({
  test,
  result,
  questions,
  metaIndex,
  settings = DEFAULT_PRACTICE_SETTINGS,
}: {
  test: PracticeTest;
  result: TestResult;
  questions: Map<string, BankQuestion>;
  metaIndex: Map<string, QuestionIndexMeta>;
  settings?: PracticeSettings;
}) {
  const attempts: PracticeAttempt[] = [];
  const createdAt = result.computed_at || new Date().toISOString();
  const examTrack: PracticeExamId = test.exam_track || 'mppsc';

  const firstFlags = new Map<string, boolean>();
  for (const row of result.per_question) {
    const cnt = await idbCountByIndex(IDB_STORES.ATTEMPTS, 'question_id', row.question_id);
    firstFlags.set(row.question_id, cnt === 0);
  }

  const excludedIds = new Set<string>();
  for (const row of result.per_question) {
    const q = questions.get(row.question_id);
    const resp = test.responses?.[row.question_id];
    const isExcluded = Boolean(resp?.exclude_from_revision || q?.revision_excluded);
    if (isExcluded) excludedIds.add(row.question_id);
    if (resp?.exclude_from_revision && q && !q.revision_excluded) {
      await idbPut(IDB_STORES.QUESTIONS, { ...q, revision_excluded: true, updated_at: createdAt });
    }
    attempts.push({
      id: attemptId(test.id, row.question_id),
      exam_track: examTrack,
      test_id: test.id,
      test_kind: test.kind,
      question_id: row.question_id,
      paper_id: row.paper_id || q?.paper_id || null,
      year: q?.year ?? null,
      subject: row.subject || null,
      topic: row.topic || null,
      subtopic: row.subtopic || null,
      outcome: row.outcome,
      selected: row.selected || [],
      answer: row.answer || null,
      answer_basis: row.answer_basis || null,
      supplied_answer: row.supplied_answer || null,
      verified_answer: row.verified_answer || null,
      disputed: Boolean(row.disputed),
      key_status: q?.supplied?.status || 'unknown',
      scoring_basis: row.answer_basis || 'unknown',
      confidence: row.outcome === 'incorrect' ? null : (row.confidence ?? (row.outcome === 'correct' ? 'confident' : null)),
      flagged: Boolean(row.flagged),
      time_spent_ms: row.time_spent_ms || 0,
      marks: row.marks || 0,
      mode: test.config?.feedback_mode || null,
      language: test.language || 'en',
      is_first_attempt: firstFlags.get(row.question_id) ?? true,
      created_at: createdAt,
      source: test.kind,
    });
  }

  await idbPutMany(IDB_STORES.ATTEMPTS, attempts);
  for (const qid of excludedIds) {
    await removeQuestionRevision(qid);
    const existingMistakes = await idbGetByIndex<PracticeMistake>(IDB_STORES.MISTAKES, 'question_id', qid);
    for (const m of existingMistakes) await idbRemove(IDB_STORES.MISTAKES, m.key);
  }
  const mistakesTouched = await updateMistakes({ test, result, metaIndex, createdAt, excludedIds });
  const revisionUpdates = [];
  const scope = settings.revision?.scope ?? 'weak_only';
  const slowSec = settings.revision?.slowAnswerSeconds ?? 120;
  for (const att of attempts) {
    if (excludedIds.has(att.question_id)) continue;
    const isEasyNew =
      scope === 'weak_only' &&
      att.outcome === 'correct' &&
      (att.confidence ?? 'confident') === 'confident' &&
      !att.flagged &&
      (att.time_spent_ms || 0) / 1000 <= slowSec;
    if (isEasyNew) {
      const existingRev = await idbGet<PracticeRevision>(IDB_STORES.REVISION, att.question_id);
      if (!existingRev) continue;
    }
    revisionUpdates.push(await applyAttemptToQuestionSchedule(att, metaIndex.get(att.question_id), settings));
  }
  return { attempts, revisionUpdates, mistakesTouched };
}

async function updateMistakes({
  test,
  result,
  metaIndex,
  createdAt,
  excludedIds,
}: {
  test: PracticeTest;
  result: TestResult;
  metaIndex: Map<string, QuestionIndexMeta>;
  createdAt: string;
  excludedIds: Set<string>;
}): Promise<PracticeMistake[]> {
  const touched: PracticeMistake[] = [];
  const examTrack: PracticeExamId = test.exam_track || 'mppsc';
  const confidenceEnabled = Boolean(test.config?.confidence && test.config.confidence !== 'off');

  for (const row of result.per_question) {
    const qid = row.question_id;
    if (excludedIds.has(qid)) continue;
    const meta = metaIndex.get(qid);
    const attempted = Boolean(row.selected && row.selected.length);

    const openFor = async (type: PracticeMistake['type'], detail: Record<string, unknown> = {}) => {
      const key = mistakeKey(qid, type);
      const existing = await idbGet<PracticeMistake>(IDB_STORES.MISTAKES, key);
      const now = new Date().toISOString();
      const record: PracticeMistake = existing
        ? { ...existing }
        : {
            key,
            exam_track: examTrack,
            question_id: qid,
            type,
            subject: row.subject || meta?.subject || null,
            topic: row.topic || meta?.topic || null,
            subtopic: row.subtopic || meta?.subtopic || null,
            paper_id: row.paper_id || meta?.paper_id || null,
            first_seen_at: createdAt,
            last_seen_at: createdAt,
            occurrences: 0,
            repeated: false,
            attempts: [],
            test_ids: [],
            status: 'open',
            history: [],
            created_at: createdAt,
            updated_at: now,
          };
      const wasResolved = record.status === 'resolved';
      record.occurrences += 1;
      record.repeated = record.occurrences >= 2;
      record.last_seen_at = createdAt;
      record.status = 'open';
      record.detail = { ...(record.detail || {}), ...detail };
      record.attempts = [
        ...(record.attempts || []).slice(-9),
        { test_id: test.id, at: createdAt, outcome: row.outcome, selected: row.selected || [], confidence: row.confidence || null, time_spent_ms: row.time_spent_ms || 0 },
      ];
      record.test_ids = Array.from(new Set([...(record.test_ids || []), test.id])).slice(-20);
      record.history = [
        ...(record.history || []).slice(-29),
        { at: createdAt, action: wasResolved ? 'reopened' : existing ? 'repeated' : 'created', test_id: test.id, outcome: row.outcome },
      ];
      record.updated_at = now;
      await idbPut(IDB_STORES.MISTAKES, record);
      touched.push(record);
    };

    const resolveType = async (type: PracticeMistake['type'], note: string) => {
      const key = mistakeKey(qid, type);
      const existing = await idbGet<PracticeMistake>(IDB_STORES.MISTAKES, key);
      if (!existing || existing.status === 'resolved') return;
      const updated: PracticeMistake = {
        ...existing,
        status: 'resolved',
        resolved_at: createdAt,
        resolution_note: note,
        history: [...(existing.history || []).slice(-29), { at: createdAt, action: 'auto_resolved', note, test_id: test.id }],
        updated_at: new Date().toISOString(),
      };
      await idbPut(IDB_STORES.MISTAKES, updated);
      touched.push(updated);
    };

    if (row.outcome === 'incorrect') {
      await openFor('incorrect', { selected: row.selected, answer: row.answer });
    } else if (!attempted) {
      await openFor('skipped', { note: 'Left unanswered.' });
    } else if (row.outcome === 'correct') {
      if (confidenceEnabled && (row.confidence === 'unsure' || row.confidence === 'guessed')) {
        await openFor('low_confidence_correct', { confidence: row.confidence });
      } else {
        await resolveType('incorrect', 'Answered correctly later.');
        await resolveType('skipped', 'Attempted and answered correctly.');
        if (confidenceEnabled) await resolveType('low_confidence_correct', 'Answered confidently.');
      }
    }

    if (row.flagged) await openFor('flagged', { note: 'Flagged for review.' });
    else await resolveType('flagged', 'Flag cleared.');
  }

  return touched;
}

export async function listPracticeMistakes(examTrack?: PracticeExamId): Promise<PracticeMistake[]> {
  const rows = await idbGetAll<PracticeMistake>(IDB_STORES.MISTAKES);
  return (examTrack ? rows.filter((m) => (m.exam_track || 'mppsc') === examTrack) : rows).sort((a, b) =>
    (b.last_seen_at || '').localeCompare(a.last_seen_at || ''),
  );
}

export async function resolveMistakeRecord(key: string, note = 'Marked resolved.'): Promise<PracticeMistake | null> {
  const existing = await idbGet<PracticeMistake>(IDB_STORES.MISTAKES, key);
  if (!existing) return null;
  const now = new Date().toISOString();
  const updated: PracticeMistake = {
    ...existing,
    status: 'resolved',
    resolved_at: now,
    resolution_note: note,
    history: [...(existing.history || []).slice(-29), { at: now, action: 'resolved_manually', note }],
    updated_at: now,
  };
  await idbPut(IDB_STORES.MISTAKES, updated);
  return updated;
}

export async function reopenMistakeRecord(key: string, note = 'Reopened.'): Promise<PracticeMistake | null> {
  const existing = await idbGet<PracticeMistake>(IDB_STORES.MISTAKES, key);
  if (!existing) return null;
  const now = new Date().toISOString();
  const updated: PracticeMistake = {
    ...existing,
    status: 'open',
    resolved_at: null,
    resolution_note: null,
    history: [...(existing.history || []).slice(-29), { at: now, action: 'reopened_manually', note }],
    updated_at: now,
  };
  await idbPut(IDB_STORES.MISTAKES, updated);
  return updated;
}

export async function removeMistakeRecord(key: string): Promise<void> {
  await idbRemove(IDB_STORES.MISTAKES, key);
}

export async function attemptHistoryForQuestion(questionId: string): Promise<PracticeAttempt[]> {
  const rows = await idbGetByIndex<PracticeAttempt>(IDB_STORES.ATTEMPTS, 'question_id', questionId);
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function allPracticeAttempts(examTrack?: PracticeExamId): Promise<PracticeAttempt[]> {
  const rows = await idbGetAll<PracticeAttempt>(IDB_STORES.ATTEMPTS);
  return examTrack ? rows.filter((a) => (a.exam_track || 'mppsc') === examTrack) : rows;
}

export { uid };
