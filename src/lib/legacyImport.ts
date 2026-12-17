import type {
  BankPaper,
  BankQuestion,
  FocusSession,
  ForestStats,
  MppscSyllabusProgressRow,
  MupDatabase,
  PracticeAttempt,
  PracticeMistake,
  PracticeRevision,
  PracticeTest,
} from '../types';
import { IDB_STORES } from '../mppsc/constants';
import { idbGetAll, idbPut, idbPutMany, idbSetMeta } from '../mppsc/idb';
import { normalisePaper, normaliseQuestion } from '../mppsc/schema';
import { migrate } from '../store/db';
import { uid } from './id';

export interface LegacyImportSummary {
  kind: 'mymppsc' | 'preptrack' | 'witherwood' | 'mypreptrack';
  summary: string;
  details: Record<string, number>;
}

/**
 * Detect and import backups from ANY of the three original apps
 * (MyMPPSC, PREPTRACK, Witherwood) or a unified MyPrepTrack backup
 * without losing any data.
 */
export async function importAnyBackupJson(
  jsonText: string,
  handlers: {
    getCurrentDb: () => MupDatabase;
    replaceDb: (next: MupDatabase) => void;
    mergeForest: (incoming: Partial<ForestStats>) => void;
    appendSessions: (sessions: FocusSession[]) => void;
    onPracticeReload: () => Promise<void>;
    setMppscSyllabusProgress: (rows: Record<string, MppscSyllabusProgressRow>) => void;
  },
): Promise<LegacyImportSummary> {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }

  // 1. MyMPPSC Backup (`format: "mymppsc-backup"`)
  if (parsed.format === 'mymppsc-backup' && parsed.payload && typeof parsed.payload === 'object') {
    const p = parsed.payload as Record<string, unknown>;
    const rawPapers = Array.isArray(p.papers) ? (p.papers as Record<string, unknown>[]) : [];
    const rawQuestions = Array.isArray(p.questions) ? (p.questions as Record<string, unknown>[]) : [];
    const rawTests = Array.isArray(p.tests) ? (p.tests as PracticeTest[]) : [];
    const rawAttempts = Array.isArray(p.attempts) ? (p.attempts as PracticeAttempt[]) : [];
    const rawMistakes = Array.isArray(p.mistakes) ? (p.mistakes as PracticeMistake[]) : [];
    const rawRevision = Array.isArray(p.revision) ? (p.revision as PracticeRevision[]) : [];
    const rawSylProg = Array.isArray(p.syllabusProgress) ? (p.syllabusProgress as MppscSyllabusProgressRow[]) : [];
    const rawSessions = Array.isArray(p.sessions) ? (p.sessions as Array<Record<string, unknown>>) : [];
    const rawImports = Array.isArray(p.imports) ? (p.imports as Array<Record<string, unknown>>) : [];
    const rawMeta = Array.isArray(p.meta) ? (p.meta as Array<{ key: string; value: unknown }>) : [];

    const papers: BankPaper[] = rawPapers.map((rp) => {
      if (rp.scoring && typeof rp.scoring === 'object' && rp.paper_id) {
        return { ...(rp as unknown as BankPaper), exam_track: 'mppsc' as const };
      }
      return normalisePaper(rp, { examTrack: 'mppsc' }).paper!;
    }).filter(Boolean);

    const paperMap = new Map(papers.map((x) => [x.paper_id, x]));
    const questions: BankQuestion[] = rawQuestions.map((rq) => {
      if (rq.language_variants && rq.supplied && rq.fingerprint) {
        return { ...(rq as unknown as BankQuestion), exam_track: 'mppsc' as const };
      }
      return normaliseQuestion(rq, { examTrack: 'mppsc', paper: paperMap.get(String(rq.paper_id || '')) || null }).question!;
    }).filter(Boolean);

    const tests = rawTests.map((t) => ({ ...t, exam_track: 'mppsc' as const }));
    const attempts = rawAttempts.map((a) => ({ ...a, exam_track: 'mppsc' as const }));
    const mistakes = rawMistakes.map((m) => ({ ...m, exam_track: 'mppsc' as const }));
    const revision = rawRevision.map((r) => ({ ...r, exam_track: 'mppsc' as const }));

    if (papers.length) await idbPutMany(IDB_STORES.PAPERS, papers);
    if (questions.length) await idbPutMany(IDB_STORES.QUESTIONS, questions);
    if (tests.length) await idbPutMany(IDB_STORES.TESTS, tests);
    if (attempts.length) await idbPutMany(IDB_STORES.ATTEMPTS, attempts);
    if (mistakes.length) await idbPutMany(IDB_STORES.MISTAKES, mistakes);
    if (revision.length) await idbPutMany(IDB_STORES.REVISION, revision);
    if (rawSylProg.length) {
      await idbPutMany(IDB_STORES.MPPSC_SYLLABUS_PROGRESS, rawSylProg);
      const map: Record<string, MppscSyllabusProgressRow> = {};
      for (const r of rawSylProg) map[r.node_id] = r;
      handlers.setMppscSyllabusProgress(map);
    }
    if (rawImports.length) await idbPutMany(IDB_STORES.IMPORTS, rawImports);
    for (const m of rawMeta) {
      if (m?.key) await idbSetMeta(m.key, m.value);
    }

    // Convert MyMPPSC focus sessions into unified FocusSession[] (deduped by startedAt+duration)
    const convertedSessions: FocusSession[] = rawSessions
      .filter((s) => Number(s.minutes) > 0 || Number(s.seconds) >= 12)
      .map((s) => ({
        id: String(s.id || uid('fs')),
        startedAt: String(s.started_at || new Date().toISOString()),
        durationMinutes: Number(s.minutes ?? Math.round((Number(s.seconds || 0) / 60) * 10) / 10),
        taskName: String(s.task_name || 'MPPSC focus session'),
        sessionType: s.session_type === 'break' ? 'break' : 'focus',
        completed: s.completed !== false,
      }));
    if (convertedSessions.length) handlers.appendSessions(convertedSessions);

    // Import MPPSC settings into db.settings.practice
    if (p.settings && typeof p.settings === 'object') {
      const cur = handlers.getCurrentDb();
      const s = p.settings as Record<string, unknown>;
      handlers.replaceDb({
        ...cur,
        settings: {
          ...cur.settings,
          practice: {
            ...cur.settings.practice,
            language: s.language === 'hi' ? 'hi' : 'en',
            feedbackMode: s.feedbackMode === 'learning' ? 'learning' : 'exam',
            defaultScoring: (s.defaultScoring as MupDatabase['settings']['practice']['defaultScoring']) || cur.settings.practice.defaultScoring,
            showTimer: s.showTimer !== false,
            autoSubmitOnExpiry: s.autoSubmitOnExpiry !== false,
            allowPause: s.allowPause !== false,
            randomizeOptions: Boolean(s.randomizeOptions),
            revision: (s.revision as MupDatabase['settings']['practice']['revision']) || cur.settings.practice.revision,
            repeatPolicy: (s.repeatPolicy as MupDatabase['settings']['practice']['repeatPolicy']) || cur.settings.practice.repeatPolicy,
          },
        },
      });
    }

    await handlers.onPracticeReload();
    return {
      kind: 'mymppsc',
      summary: `Restored MyMPPSC backup: ${questions.length} questions, ${papers.length} papers, ${tests.length} tests, ${attempts.length} attempts, ${mistakes.length} mistakes, ${revision.length} revision items, and ${convertedSessions.length} focus sessions.`,
      details: {
        papers: papers.length,
        questions: questions.length,
        tests: tests.length,
        attempts: attempts.length,
        mistakes: mistakes.length,
        revision: revision.length,
        sessions: convertedSessions.length,
      },
    };
  }

  // 2. Witherwood Backup (`{ version: 1, data: { livingTrees, ... } }` OR flat `{ livingTrees, ... }`)
  const witherPayload =
    parsed.data && typeof parsed.data === 'object' && 'livingTrees' in (parsed.data as Record<string, unknown>)
      ? (parsed.data as Record<string, unknown>)
      : 'livingTrees' in parsed
        ? parsed
        : null;
  if (witherPayload) {
    const forestPatch: Partial<ForestStats> = {
      livingTrees: Math.max(0, Number(witherPayload.livingTrees) || 0),
      totalFocusMinutes: Math.max(0, Number(witherPayload.totalFocusMinutes ?? witherPayload.totalMinutes) || 0),
      todayFocusMinutes: Math.max(0, Number(witherPayload.todayFocusMinutes) || 0),
      bestDayMinutes: Math.max(0, Number(witherPayload.bestDayMinutes) || 0),
      streakDays: Math.max(0, Number(witherPayload.streakDays ?? witherPayload.streak) || 0),
      lastFocusDate: typeof witherPayload.lastFocusDate === 'string' ? witherPayload.lastFocusDate : '',
    };
    handlers.mergeForest(forestPatch);

    let importedTasks = 0;
    if (Array.isArray(witherPayload.tasks) && witherPayload.tasks.length) {
      const cur = handlers.getCurrentDb();
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();
      const extraTasks: MupDatabase['tasks'] = witherPayload.tasks
        .map((t): MupDatabase['tasks'][number] | null => {
          if (!t || typeof t !== 'object') return null;
          const row = t as Record<string, unknown>;
          const name = String(row.text || row.name || row.title || '').trim();
          if (!name) return null;
          const done = Boolean(row.done) || row.status === 'completed';
          return {
            id: typeof row.id === 'string' ? row.id : uid('ww-task'),
            name,
            subjectMapping: 'General',
            syllabusContext: null,
            studyStage: 'R0',
            source: 'Witherwood',
            priority: 'normal',
            priorityBucket: 'general',
            deadline: typeof row.date === 'string' ? row.date : today,
            completedAt: done ? now : null,
            status: done ? 'completed' : 'upcoming',
            startTime: null,
            endTime: null,
            estimateMin: 30,
            linkedTopicId: null,
            linkedSubtopicId: null,
            notes: 'Imported from Witherwood',
            createdAt: now,
          };
        })
        .filter((x): x is MupDatabase['tasks'][number] => x !== null);
      if (extraTasks.length) {
        importedTasks = extraTasks.length;
        handlers.replaceDb({ ...cur, tasks: [...cur.tasks, ...extraTasks] });
      }
    }

    if ((forestPatch.totalFocusMinutes || 0) > 0) {
      handlers.appendSessions([
        {
          id: uid('ww-hist'),
          startedAt: new Date().toISOString(),
          durationMinutes: forestPatch.totalFocusMinutes || 0,
          taskName: `Witherwood History (${forestPatch.livingTrees || 0} living trees)`,
          sessionType: 'focus',
          completed: true,
        },
      ]);
    }

    return {
      kind: 'witherwood',
      summary: `Imported Witherwood Forest: ${forestPatch.livingTrees} living trees, ${Math.round((forestPatch.totalFocusMinutes || 0) / 60)}h total focus, and ${importedTasks} tasks preserved.`,
      details: {
        livingTrees: forestPatch.livingTrees || 0,
        totalFocusMinutes: forestPatch.totalFocusMinutes || 0,
        streakDays: forestPatch.streakDays || 0,
        tasks: importedTasks,
      },
    };
  }

  // 3. Unified MyPrepTrack Backup (`app: 'MYPREPTRACK'`)
  if (parsed.app === 'MYPREPTRACK' && parsed.main && typeof parsed.main === 'object') {
    const nextMain = migrate(parsed.main);
    handlers.replaceDb(nextMain);
    if (parsed.mppsc && typeof parsed.mppsc === 'object') {
      const m = parsed.mppsc as Record<string, unknown>;
      if (Array.isArray(m.papers)) await idbPutMany(IDB_STORES.PAPERS, m.papers);
      if (Array.isArray(m.questions)) await idbPutMany(IDB_STORES.QUESTIONS, m.questions);
      if (Array.isArray(m.tests)) await idbPutMany(IDB_STORES.TESTS, m.tests);
      if (Array.isArray(m.attempts)) await idbPutMany(IDB_STORES.ATTEMPTS, m.attempts);
      if (Array.isArray(m.mistakes)) await idbPutMany(IDB_STORES.MISTAKES, m.mistakes);
      if (Array.isArray(m.revision)) await idbPutMany(IDB_STORES.REVISION, m.revision);
      if (Array.isArray(m.syllabusProgress)) {
        await idbPutMany(IDB_STORES.MPPSC_SYLLABUS_PROGRESS, m.syllabusProgress);
        const map: Record<string, MppscSyllabusProgressRow> = {};
        for (const r of m.syllabusProgress as MppscSyllabusProgressRow[]) map[r.node_id] = r;
        handlers.setMppscSyllabusProgress(map);
      }
      await handlers.onPracticeReload();
    }
    return {
      kind: 'mypreptrack',
      summary: `Restored full MyPrepTrack unified backup (${nextMain.tasks.length} tasks, ${nextMain.focusSessions.length} focus sessions, ${nextMain.forest.livingTrees} living trees).`,
      details: {
        tasks: nextMain.tasks.length,
        sessions: nextMain.focusSessions.length,
        livingTrees: nextMain.forest.livingTrees,
      },
    };
  }

  // 4. PREPTRACK Backup (`tasks` in parsed)
  if ('tasks' in parsed) {
    const next = migrate(parsed);
    handlers.replaceDb(next);
    return {
      kind: 'preptrack',
      summary: `Restored PREPTRACK backup: ${next.tasks.length} tasks, ${Object.keys(next.progress).length} syllabus items, ${next.lectures.length} lecture series, ${next.prelimsTests.length + next.mainsTests.length} tests.`,
      details: {
        tasks: next.tasks.length,
        progress: Object.keys(next.progress).length,
        lectures: next.lectures.length,
        sessions: next.focusSessions.length,
      },
    };
  }

  throw new Error('Unrecognized backup format. Expected a MyMPPSC, PREPTRACK, Witherwood, or MyPrepTrack JSON backup.');
}

export async function exportUnifiedBackup(db: MupDatabase) {
  const [papers, questions, tests, attempts, mistakes, revision, syllabusProgress, imports] = await Promise.all([
    idbGetAll(IDB_STORES.PAPERS),
    idbGetAll(IDB_STORES.QUESTIONS),
    idbGetAll(IDB_STORES.TESTS),
    idbGetAll(IDB_STORES.ATTEMPTS),
    idbGetAll(IDB_STORES.MISTAKES),
    idbGetAll(IDB_STORES.REVISION),
    idbGetAll(IDB_STORES.MPPSC_SYLLABUS_PROGRESS),
    idbGetAll(IDB_STORES.IMPORTS),
  ]);
  return {
    app: 'MYPREPTRACK',
    format: 'mypreptrack-unified-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    main: db,
    mppsc: { papers, questions, tests, attempts, mistakes, revision, syllabusProgress, imports },
  };
}

export async function readAllMppscIdbCounts() {
  const [questions, tests, attempts, mistakes, revision] = await Promise.all([
    idbGetAll(IDB_STORES.QUESTIONS),
    idbGetAll(IDB_STORES.TESTS),
    idbGetAll(IDB_STORES.ATTEMPTS),
    idbGetAll(IDB_STORES.MISTAKES),
    idbGetAll(IDB_STORES.REVISION),
  ]);
  return {
    questions: questions.length,
    tests: tests.length,
    attempts: attempts.length,
    mistakes: mistakes.length,
    revision: revision.length,
  };
}

export async function putMppscSyllabusRow(row: MppscSyllabusProgressRow) {
  await idbPut(IDB_STORES.MPPSC_SYLLABUS_PROGRESS, row);
}
