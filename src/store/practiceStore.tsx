import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  BankPaper,
  BankQuestion,
  MppscSyllabusProgressRow,
  MppscSyllabusStatus,
  PracticeAttempt,
  PracticeExamId,
  PracticeMistake,
  PracticeRevision,
  PracticeTest,
  QuestionIndexMeta,
} from '../types';
import { IDB_STORES } from '../mppsc/constants';
import { idbGet, idbGetAll, idbPut, idbRemove } from '../mppsc/idb';
import { buildQuestionMeta, ensureBuiltinMppscBank } from '../mppsc/importer';
import { reopenMistakeRecord, removeMistakeRecord, resolveMistakeRecord } from '../mppsc/attempts';
import {
  computeQuestionSchedule,
  ensureQuestionRevision,
  removeQuestionRevision,
  rescheduleQuestionRevision,
} from '../mppsc/revision';
import { createPracticeTest, savePracticeTest, submitPracticeTest } from '../mppsc/tests';
import { useStore } from './store';

export interface PracticeContextValue {
  ready: boolean;
  loadingError: string | null;
  activeBankExam: PracticeExamId;
  setActiveBankExam: (exam: PracticeExamId) => void;
  papers: Map<string, BankPaper>;
  questionIndex: Map<string, QuestionIndexMeta>;
  tests: PracticeTest[];
  attempts: PracticeAttempt[];
  mistakes: PracticeMistake[];
  revisions: PracticeRevision[];
  mppscSyllabusProgress: Record<string, MppscSyllabusProgressRow>;
  setMppscSyllabusProgressMap: (next: Record<string, MppscSyllabusProgressRow>) => void;
  reloadFromIdb: () => Promise<void>;
  getQuestionsByIds: (ids: string[]) => Promise<Map<string, BankQuestion>>;
  updateQuestionRecord: (q: BankQuestion) => Promise<void>;
  deleteQuestionRecord: (id: string) => Promise<void>;
  startPracticeTest: (args: Parameters<typeof createPracticeTest>[0]) => Promise<PracticeTest>;
  persistTest: (test: PracticeTest) => Promise<PracticeTest>;
  finishPracticeTest: (test: PracticeTest, auto?: boolean) => Promise<Awaited<ReturnType<typeof submitPracticeTest>>>;
  abandonTest: (test: PracticeTest) => Promise<void>;
  resolveMistake: (key: string) => Promise<void>;
  reopenMistake: (key: string) => Promise<void>;
  removeMistake: (key: string) => Promise<void>;
  markQuestionRevised: (questionId: string, outcome?: 'correct' | 'incorrect') => Promise<void>;
  rescheduleRevision: (questionId: string, dateKey: string, note?: string) => Promise<void>;
  addManualRevision: (questionId: string) => Promise<void>;
  removeRevision: (questionId: string) => Promise<void>;
  setMppscNodeStatus: (nodeId: string, status: MppscSyllabusStatus, notes?: string) => Promise<void>;
}

const PracticeContext = createContext<PracticeContextValue | null>(null);

export function PracticeProvider({ children }: { children: React.ReactNode }) {
  const { db, authState, getRepository } = useStore();
  const [ready, setReady] = useState(false);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [activeBankExam, setActiveBankExam] = useState<PracticeExamId>(() =>
    db.settings.examTrack === 'upsc' ? 'upsc' : 'mppsc',
  );
  const [allPapers, setAllPapers] = useState<BankPaper[]>([]);
  const [allMetas, setAllMetas] = useState<QuestionIndexMeta[]>([]);
  const [allTests, setAllTests] = useState<PracticeTest[]>([]);
  const [allAttempts, setAllAttempts] = useState<PracticeAttempt[]>([]);
  const [allMistakes, setAllMistakes] = useState<PracticeMistake[]>([]);
  const [allRevisions, setAllRevisions] = useState<PracticeRevision[]>([]);
  const [mppscSyllabusProgress, setMppscSyllabusProgress] = useState<Record<string, MppscSyllabusProgressRow>>({});

  useEffect(() => {
    if (db.settings.examTrack === 'upsc') setActiveBankExam('upsc');
    else if (db.settings.examTrack === 'mppsc') setActiveBankExam('mppsc');
  }, [db.settings.examTrack]);

  const reloadFromIdb = useCallback(async () => {
    const [pRows, qRows, tRows, aRows, mRows, rRows, sRows] = await Promise.all([
      idbGetAll<BankPaper>(IDB_STORES.PAPERS),
      idbGetAll<BankQuestion>(IDB_STORES.QUESTIONS),
      idbGetAll<PracticeTest>(IDB_STORES.TESTS),
      idbGetAll<PracticeAttempt>(IDB_STORES.ATTEMPTS),
      idbGetAll<PracticeMistake>(IDB_STORES.MISTAKES),
      idbGetAll<PracticeRevision>(IDB_STORES.REVISION),
      idbGetAll<MppscSyllabusProgressRow>(IDB_STORES.MPPSC_SYLLABUS_PROGRESS),
    ]);
    const qIds = new Set(qRows.map((q) => q.id));
    const validRevs = qIds.size > 0 ? rRows.filter((r) => qIds.has(r.question_id)) : rRows;
    const validMistakes = qIds.size > 0 ? mRows.filter((m) => qIds.has(m.question_id)) : mRows;
    if (qIds.size > 0 && (validRevs.length !== rRows.length || validMistakes.length !== mRows.length)) {
      const staleRevs = rRows.filter((r) => !qIds.has(r.question_id));
      const staleMistakes = mRows.filter((m) => !qIds.has(m.question_id));
      void Promise.all([
        ...staleRevs.map((r) => idbRemove(IDB_STORES.REVISION, r.question_id)),
        ...staleMistakes.map((m) => idbRemove(IDB_STORES.MISTAKES, m.key)),
      ]).catch(() => {});
    }
    setAllPapers(pRows);
    setAllMetas(qRows.map(buildQuestionMeta));
    setAllTests(tRows.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    setAllAttempts(aRows);
    setAllMistakes(validMistakes.sort((a, b) => (b.last_seen_at || '').localeCompare(a.last_seen_at || '')));
    setAllRevisions(validRevs);
    const sylMap: Record<string, MppscSyllabusProgressRow> = {};
    for (const row of sRows) sylMap[row.node_id] = row;
    setMppscSyllabusProgress(sylMap);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await reloadFromIdb();
        const res = await ensureBuiltinMppscBank();
        if (!cancelled) {
          if (res.error) setLoadingError(res.error);
          if (res.loaded) await reloadFromIdb();
          setReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadingError(err instanceof Error ? err.message : String(err));
          setReady(true);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [reloadFromIdb]);

  useEffect(() => {
    const onSynced = () => { void reloadFromIdb(); };
    window.addEventListener('mypreptrack:practice-synced', onSynced);
    if (authState === 'signed-in') void reloadFromIdb();
    return () => { window.removeEventListener('mypreptrack:practice-synced', onSynced); };
  }, [authState, reloadFromIdb]);

  const papers = useMemo(() => {
    const m = new Map<string, BankPaper>();
    for (const p of allPapers) if ((p.exam_track || 'mppsc') === activeBankExam) m.set(p.paper_id, p);
    return m;
  }, [allPapers, activeBankExam]);

  const questionIndex = useMemo(() => {
    const m = new Map<string, QuestionIndexMeta>();
    for (const q of allMetas) if (q.exam_track === activeBankExam) m.set(q.id, q);
    return m;
  }, [allMetas, activeBankExam]);

  const tests = useMemo(() => allTests.filter((t) => (t.exam_track || 'mppsc') === activeBankExam), [allTests, activeBankExam]);
  const attempts = useMemo(() => allAttempts.filter((a) => (a.exam_track || 'mppsc') === activeBankExam), [allAttempts, activeBankExam]);
  const mistakes = useMemo(() => allMistakes.filter((m) => (m.exam_track || 'mppsc') === activeBankExam), [allMistakes, activeBankExam]);
  const revisions = useMemo(() => allRevisions.filter((r) => (r.exam_track || 'mppsc') === activeBankExam), [allRevisions, activeBankExam]);

  const getQuestionsByIds = useCallback(async (ids: string[]) => {
    const map = new Map<string, BankQuestion>();
    const results = await Promise.all(ids.map((id) => idbGet<BankQuestion>(IDB_STORES.QUESTIONS, id)));
    for (const q of results) if (q) map.set(q.id, q);
    return map;
  }, []);

  const updateQuestionRecord = useCallback(async (q: BankQuestion) => {
    q.updated_at = new Date().toISOString();
    await idbPut(IDB_STORES.QUESTIONS, q);
    await reloadFromIdb();
  }, [reloadFromIdb]);

  const deleteQuestionRecord = useCallback(async (id: string) => {
    const staleMistakes = allMistakes.filter((m) => m.question_id === id);
    await Promise.all([
      idbRemove(IDB_STORES.QUESTIONS, id),
      removeQuestionRevision(id),
      ...staleMistakes.map((m) => idbRemove(IDB_STORES.MISTAKES, m.key)),
    ]);
    await reloadFromIdb();
  }, [allMistakes, reloadFromIdb]);

  const startPracticeTest = useCallback(async (args: Parameters<typeof createPracticeTest>[0]) => {
    const test = await createPracticeTest({ ...args, examTrack: args.examTrack ?? activeBankExam, settings: db.settings.practice });
    setAllTests((prev) => [test, ...prev.filter((t) => t.id !== test.id)]);
    return test;
  }, [activeBankExam, db.settings.practice]);

  const persistTest = useCallback(async (test: PracticeTest) => {
    const saved = await savePracticeTest(test);
    setAllTests((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
    return saved;
  }, []);

  const finishPracticeTest = useCallback(async (test: PracticeTest, auto = false) => {
    const questions = await getQuestionsByIds(test.question_ids);
    const out = await submitPracticeTest({
      test,
      questions,
      metaIndex: questionIndex,
      settings: db.settings.practice,
      auto,
    });
    await reloadFromIdb();
    const repo = getRepository();
    if (repo) {
      const exam = out.test.exam_track || 'mppsc';
      void repo.upsertPracticeRecords('practice_tests', [{ record_id: out.test.id, exam, payload: out.test }]).catch(() => {});
      void repo.upsertPracticeRecords('practice_attempts', out.recorded.attempts.map((a) => ({ record_id: a.id, exam, payload: a }))).catch(() => {});
      void repo.upsertPracticeRecords('practice_mistakes', out.recorded.mistakesTouched.map((m) => ({ record_id: m.key, exam, payload: m }))).catch(() => {});
      void repo.upsertPracticeRecords('practice_revisions', out.recorded.revisionUpdates.map((r) => ({ record_id: r.question_id, exam, payload: r }))).catch(() => {});
    }
    return out;
  }, [getQuestionsByIds, questionIndex, db.settings.practice, reloadFromIdb, getRepository]);

  const abandonTest = useCallback(async (test: PracticeTest) => {
    test.status = 'abandoned';
    test.timer.running = false;
    await persistTest(test);
  }, [persistTest]);

  const resolveMistake = useCallback(async (key: string) => {
    const u = await resolveMistakeRecord(key);
    await reloadFromIdb();
    const repo = getRepository();
    if (u && repo) void repo.upsertPracticeRecords('practice_mistakes', [{ record_id: u.key, exam: u.exam_track || 'mppsc', payload: u }]).catch(() => {});
  }, [reloadFromIdb, getRepository]);

  const reopenMistake = useCallback(async (key: string) => {
    const u = await reopenMistakeRecord(key);
    await reloadFromIdb();
    const repo = getRepository();
    if (u && repo) void repo.upsertPracticeRecords('practice_mistakes', [{ record_id: u.key, exam: u.exam_track || 'mppsc', payload: u }]).catch(() => {});
  }, [reloadFromIdb, getRepository]);

  const removeMistake = useCallback(async (key: string) => {
    await removeMistakeRecord(key);
    await reloadFromIdb();
  }, [reloadFromIdb]);

  const markQuestionRevised = useCallback(async (questionId: string, outcome: 'correct' | 'incorrect' = 'correct') => {
    const existing = await idbGet<PracticeRevision>(IDB_STORES.REVISION, questionId);
    const meta = questionIndex.get(questionId);
    const sched = computeQuestionSchedule({
      prev: existing || null,
      outcome,
      confidence: outcome === 'correct' ? 'confident' : null,
      settings: db.settings.practice,
    });
    const now = new Date().toISOString();
    const next: PracticeRevision = {
      question_id: questionId,
      exam_track: existing?.exam_track || meta?.exam_track || activeBankExam,
      subject: existing?.subject || meta?.subject || null,
      topic: existing?.topic || meta?.topic || null,
      subtopic: existing?.subtopic || meta?.subtopic || null,
      paper_id: existing?.paper_id || meta?.paper_id || null,
      state: sched.state,
      level: sched.level,
      ease: sched.ease,
      streak: sched.streak,
      lapses: sched.lapses,
      interval_days: sched.interval_days,
      next_due: sched.next_due,
      reason: sched.reason,
      basis: sched.basis,
      last_result: { outcome, at: now, test_id: null },
      history: [...(existing?.history || []).slice(-49), { at: now, outcome, interval_days: sched.interval_days, next_due: sched.next_due, reason: sched.reason }],
      manual_override: false,
      created_at: existing?.created_at || now,
      updated_at: now,
      added_by: existing?.added_by || 'manual',
    };
    await idbPut(IDB_STORES.REVISION, next);
    await reloadFromIdb();
    const repo = getRepository();
    if (repo) void repo.upsertPracticeRecords('practice_revisions', [{ record_id: next.question_id, exam: next.exam_track, payload: next }]).catch(() => {});
  }, [questionIndex, db.settings.practice, activeBankExam, reloadFromIdb, getRepository]);

  const rescheduleRevision = useCallback(async (questionId: string, dateKey: string, note?: string) => {
    const u = await rescheduleQuestionRevision(questionId, dateKey, note);
    await reloadFromIdb();
    const repo = getRepository();
    if (u && repo) void repo.upsertPracticeRecords('practice_revisions', [{ record_id: u.question_id, exam: u.exam_track, payload: u }]).catch(() => {});
  }, [reloadFromIdb, getRepository]);

  const addManualRevision = useCallback(async (questionId: string) => {
    const u = await ensureQuestionRevision(questionId, questionIndex.get(questionId));
    await reloadFromIdb();
    const repo = getRepository();
    if (repo) void repo.upsertPracticeRecords('practice_revisions', [{ record_id: u.question_id, exam: u.exam_track, payload: u }]).catch(() => {});
  }, [questionIndex, reloadFromIdb, getRepository]);

  const removeRevision = useCallback(async (questionId: string) => {
    await removeQuestionRevision(questionId);
    await reloadFromIdb();
  }, [reloadFromIdb]);

  const setMppscNodeStatus = useCallback(async (nodeId: string, status: MppscSyllabusStatus, notes?: string) => {
    const existing = mppscSyllabusProgress[nodeId];
    const row: MppscSyllabusProgressRow = {
      node_id: nodeId,
      status,
      notes: notes !== undefined ? notes : existing?.notes ?? '',
      priority: existing?.priority ?? null,
      target_date: existing?.target_date ?? null,
      in_plan: existing?.in_plan ?? false,
      updated_at: new Date().toISOString(),
    };
    await idbPut(IDB_STORES.MPPSC_SYLLABUS_PROGRESS, row);
    setMppscSyllabusProgress((prev) => ({ ...prev, [nodeId]: row }));
    const repo = getRepository();
    if (repo) void repo.upsertMppscSyllabus([row]).catch(() => {});
  }, [mppscSyllabusProgress, getRepository]);

  const value = useMemo<PracticeContextValue>(() => ({
    ready, loadingError, activeBankExam, setActiveBankExam,
    papers, questionIndex, tests, attempts, mistakes, revisions,
    mppscSyllabusProgress,
    setMppscSyllabusProgressMap: setMppscSyllabusProgress,
    reloadFromIdb, getQuestionsByIds, updateQuestionRecord, deleteQuestionRecord,
    startPracticeTest, persistTest, finishPracticeTest, abandonTest,
    resolveMistake, reopenMistake, removeMistake,
    markQuestionRevised, rescheduleRevision, addManualRevision, removeRevision,
    setMppscNodeStatus,
  }), [
    ready, loadingError, activeBankExam, papers, questionIndex, tests, attempts, mistakes, revisions,
    mppscSyllabusProgress, reloadFromIdb, getQuestionsByIds, updateQuestionRecord, deleteQuestionRecord,
    startPracticeTest, persistTest, finishPracticeTest, abandonTest,
    resolveMistake, reopenMistake, removeMistake,
    markQuestionRevised, rescheduleRevision, addManualRevision, removeRevision, setMppscNodeStatus,
  ]);

  return <PracticeContext.Provider value={value}>{children}</PracticeContext.Provider>;
}

export function usePractice(): PracticeContextValue {
  const ctx = useContext(PracticeContext);
  if (!ctx) throw new Error('usePractice must be used within PracticeProvider');
  return ctx;
}
