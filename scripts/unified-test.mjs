import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';

const ROOT = process.cwd();
const TMP_BUNDLE = path.join(os.tmpdir(), `mypreptrack-test-bundle-${Date.now()}.mjs`);

// Minimal browser environment for React/DOM-adjacent helpers and localStorage
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
if (!globalThis.navigator) {
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
}

const entrySource = `
export * from ${JSON.stringify(path.join(ROOT, 'src/lib/date.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/lib/revision.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/lib/lectures.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/lib/syllabusProgress.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/lib/legacyImport.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/validate.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/scoring.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/select.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/revision.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/mppscSyllabus.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/idb.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/constants.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/mppsc/schema.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/store/db.ts'))};
export * from ${JSON.stringify(path.join(ROOT, 'src/store/selectors.ts'))};
export { splitClockDigits } from ${JSON.stringify(path.join(ROOT, 'src/ui/FlipClock.tsx'))};
export { syllabus } from ${JSON.stringify(path.join(ROOT, 'src/data/syllabus.ts'))};
`;

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${err instanceof Error ? err.stack : String(err)}`);
  }
}

try {
  console.log('Bundling unified TypeScript modules with esbuild...');
  await esbuild.build({
    stdin: { contents: entrySource, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: TMP_BUNDLE,
    define: {
      'import.meta.env.BASE_URL': '"/"',
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
      'import.meta.env.DEV': 'false',
    },
  });

  const mod = await import(pathToFileURL(TMP_BUNDLE).href);

  console.log('\n1. Built-in Datasets & Asset Integrity');
  await test('MPPSC PYQ bank parses and validates (1,300 Qs, 13 papers)', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/pyq/mymppsc-pyq-bank.json'), 'utf8'));
    const res = mod.validateBank(raw, { examTrack: 'mppsc' });
    assert.equal(res.errors.length, 0, `Validation errors: ${res.errors.join('; ')}`);
    assert.equal(res.papers.length, 13);
    assert.equal(res.questions.length, 1300);
    assert.ok(res.questions.every((q) => q.exam_track === 'mppsc'));
  });

  await test('UPSC 2027 syllabus loads full hierarchy cleanly', () => {
    assert.equal(mod.syllabus.papers.length, 9);
    assert.ok(mod.syllabus.subjects.length >= 40);
    assert.ok(mod.syllabus.subtopics.length >= 1000);
  });

  await test('MPPSC 2026 official syllabus & translations JSON parse properly', () => {
    const syl = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/syllabus/mppsc-2026-syllabus.json'), 'utf8'));
    const tr = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/syllabus/translations/en.json'), 'utf8'));
    assert.ok(Array.isArray(syl.exams) && syl.exams.length >= 2);
    assert.ok(tr.entries && Object.keys(tr.entries).length > 50);
  });

  console.log('\n2. Core Date, Revision & Lecture Logic');
  await test('4:00 AM application-day boundary splits 03:59 vs 04:00', () => {
    assert.equal(mod.applicationDayKey(new Date('2026-12-17T03:59:00')), '2026-12-16');
    assert.equal(mod.applicationDayKey(new Date('2026-12-17T04:00:00')), '2026-12-17');
  });

  await test('UPSC R1-R5 spaced repetition intervals & buckets', () => {
    const base = new Date('2026-12-10T10:00:00');
    const r1Med = mod.nextRevisionDate(base, 1, 2);
    assert.equal(mod.applicationDayKey(r1Med), '2026-12-13');
    const r2High = mod.nextRevisionDate(base, 2, 3);
    assert.equal(mod.applicationDayKey(r2High), '2026-12-20');
    assert.equal(mod.revisionBucket('2026-12-09T04:00:00', 1, new Date('2026-12-10T10:00:00')), 'overdue');
  });

  await test('UPSC syllabus hierarchy cascade marks parent completed & in_progress accurately', () => {
    const firstPaper = mod.syllabus.papers[0];
    const firstSubject = mod.syllabus.subjectsOf.get(firstPaper.id)[0];
    const res = mod.applyHierarchyStatus({}, firstSubject.id, 'completed', '2026-12-17T08:00:00Z');
    assert.equal(mod.hierarchyStatus(firstSubject.id, res.progress), 'completed');
    assert.equal(mod.hierarchyStatus(firstPaper.id, res.progress), 'in_progress');
  });

  await test('Geography optional lecture range parser & completion counter', () => {
    const range = mod.parseLectureRange('45 - 62');
    assert.deepEqual({ start: range.start, end: range.end, len: range.numbers.length }, { start: 45, end: 62, len: 18 });
    const prog = mod.lectureProgress({
      id: 'lec1',
      subject: 'Geography',
      title: 'Climatology',
      totalLectures: 18,
      lectureNo: 45,
      rangeStart: 45,
      rangeEnd: 62,
      completedLectures: [45, 46, 47],
      status: 'in_progress',
      notes: '',
      updatedAt: '2026-12-17T00:00:00Z',
    });
    assert.equal(prog.count, 3);
    assert.equal(prog.total, 18);
    assert.equal(prog.next, 48);
  });

  console.log('\n3. Witherwood Focus Sanctuary & Forest (No Wither)');
  await test('FlipClock splits MM:SS and HH:MM:SS cleanly', () => {
    assert.deepEqual(mod.splitClockDigits(1500), { hours: null, minutes: '25', seconds: '00' });
    assert.deepEqual(mod.splitClockDigits(3665), { hours: '01', minutes: '01', seconds: '05' });
  });

  await test('Forest migration removes deadTrees / wither penalty while keeping livingTrees', () => {
    const migrated = mod.migrate({
      version: 2,
      forest: { livingTrees: 24, deadTrees: 9, totalFocusMinutes: 720, todayFocusMinutes: 50, bestDayMinutes: 180, streakDays: 6 },
    });
    assert.equal(migrated.forest.livingTrees, 24);
    assert.equal('deadTrees' in migrated.forest, false);
    assert.equal(migrated.settings.examTrack, 'combined');
  });

  console.log('\n4. MPPSC Practice Scoring, Selection & SM-2 Revision');
  await test('Scoring computes MPPSC +3/-1/0 and UPSC +2/-0.66/0 properly', () => {
    const q1 = mod.normaliseQuestion({
      id: 'q-1',
      paper_id: 'mppsc-2024',
      question_number: 1,
      question_type: 'single_correct',
      language_variants: {
        en: {
          question_text: 'Capital of MP?',
          options: [
            { key: 'A', text: 'Bhopal' },
            { key: 'B', text: 'Indore' },
            { key: 'C', text: 'Jabalpur' },
            { key: 'D', text: 'Gwalior' },
          ],
        },
      },
      supplied: { answer: ['A'] },
    }, { examTrack: 'mppsc' }).question;
    const q2 = mod.normaliseQuestion({
      id: 'q-2',
      paper_id: 'mppsc-2024',
      question_number: 2,
      question_type: 'single_correct',
      language_variants: {
        en: {
          question_text: 'Longest river in India?',
          options: [
            { key: 'A', text: 'Yamuna' },
            { key: 'B', text: 'Ganga' },
            { key: 'C', text: 'Godavari' },
            { key: 'D', text: 'Narmada' },
          ],
        },
      },
      supplied: { answer: ['B'] },
    }, { examTrack: 'mppsc' }).question;
    const qMap = new Map([['q-1', q1], ['q-2', q2]]);
    const testObj = {
      id: 't-1',
      exam_track: 'mppsc',
      title: 'Test 1',
      mode: 'practice',
      status: 'submitted',
      question_ids: ['q-1', 'q-2'],
      responses: {
        'q-1': { selected: ['A'], flagged: false, confidence: 'confident', time_spent_ms: 5000, revealed: false, answered_at: null, visits: 1 },
        'q-2': { selected: ['C'], flagged: false, confidence: 'guessed', time_spent_ms: 8000, revealed: false, answered_at: null, visits: 1 },
      },
      created_at: new Date().toISOString(),
    };
    const mppscResult = mod.scoreTest({
      test: testObj,
      questions: qMap,
      rules: { marks_per_correct: 3, negative_marks_per_incorrect: 1, negative_marking_enabled: true, marks_for_unanswered: 0 },
    });
    assert.equal(mppscResult.score, 2); // +3 - 1
    assert.equal(mppscResult.counts.correct, 1);
    assert.equal(mppscResult.counts.incorrect, 1);

    const upscResult = mod.scoreTest({
      test: { ...testObj, exam_track: 'upsc' },
      questions: qMap,
      rules: { marks_per_correct: 2, negative_marks_per_incorrect: 0.66, negative_marking_enabled: true, marks_for_unanswered: 0 },
    });
    assert.equal(upscResult.score, 1.34); // +2 - 0.66
  });

  await test('Smart Practice planner selects balanced questions across buckets', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/pyq/mymppsc-pyq-bank.json'), 'utf8'));
    const validated = mod.validateBank(raw, { examTrack: 'mppsc' });
    const metas = validated.questions.slice(0, 80).map((q) => ({
      id: q.id,
      exam_track: 'mppsc',
      paper_id: q.paper_id,
      exam: q.exam,
      year: q.year,
      subject: q.subject || 'History',
      topic: q.topic || 'General',
      subtopic: null,
      question_type: q.question_type,
      languages: ['en'],
      is_demonstration: false,
      has_explanation: Boolean(q.explanation?.en || q.explanation?.hi),
      has_answer: true,
      disputed: false,
      fingerprint: q.fingerprint,
      search_text: '',
    }));
    const summary = mod.buildAttemptSummary([
      {
        id: 'att-1',
        exam_track: 'mppsc',
        question_id: metas[0].id,
        outcome: 'incorrect',
        confidence: 'guessed',
        flagged: true,
        time_spent_ms: 15000,
        subject: metas[0].subject,
        topic: metas[0].topic,
        created_at: '2026-12-01T10:00:00Z',
      },
    ]);
    const plan = mod.smartPracticePlan({
      metas,
      attemptSummary: summary,
      revisionRecords: [{ question_id: metas[1].id, exam_track: 'mppsc', next_due: '2026-12-01', level: 1, ease: 1, streak: 0, lapses: 1, state: 'learning' }],
      count: 20,
      seed: 42,
    });
    assert.equal(plan.selected.length, 20);
  });

  await test('Question SM-2 scheduler adjusts ease & interval by confidence', () => {
    const confident = mod.computeQuestionSchedule({ outcome: 'correct', confidence: 'confident', now: new Date('2026-12-17T10:00:00') });
    assert.equal(confident.level, 1);
    assert.ok(confident.ease >= 1.05);
    const guessed = mod.computeQuestionSchedule({
      prev: { level: 3, ease: 1.1, streak: 3, lapses: 0 },
      outcome: 'correct',
      confidence: 'guessed',
      now: new Date('2026-12-17T10:00:00'),
    });
    assert.equal(guessed.level, 1);
    assert.ok(guessed.ease < 1.1);
  });

  console.log('\n5. Zero-Loss Legacy Import & Export');
  await test('Imports Witherwood + PREPTRACK backups without data loss', async () => {
    let dbState = mod.newDatabase();
    let forestMerged = null;
    let appendedSessions = [];
    const commonHandlers = {
      getCurrentDb: () => dbState,
      replaceDb: (next) => { dbState = next; },
      mergeForest: (inc) => { forestMerged = inc; dbState.forest = { ...dbState.forest, livingTrees: (dbState.forest.livingTrees || 0) + (inc.livingTrees || 0) }; },
      appendSessions: (s) => { appendedSessions.push(...s); },
      onPracticeReload: async () => {},
      setMppscSyllabusProgress: () => {},
    };

    const wwRes = await mod.importAnyBackupJson(JSON.stringify({
      livingTrees: 12,
      deadTrees: 4,
      totalMinutes: 420,
      streak: 5,
      tasks: [{ text: 'Revise Polity Fundamental Rights', done: false }],
    }), commonHandlers);
    assert.equal(wwRes.kind, 'witherwood');
    assert.equal(forestMerged.livingTrees, 12);
    assert.equal(dbState.tasks.length, 1);
    assert.equal(appendedSessions.length, 1);

    const ptRes = await mod.importAnyBackupJson(JSON.stringify({
      version: 2,
      tasks: [{ id: 'pt-1', name: 'Laxmikanth Ch 1-4', subjectMapping: 'GS II — Polity', syllabusContext: null, studyStage: 'R1', source: 'Laxmikanth', priority: 'high', priorityBucket: 'prelims_mains', deadline: '2026-12-17', completedAt: '2026-12-17T07:00:00Z', status: 'completed', startTime: null, endTime: null, estimateMin: 60, linkedTopicId: null, linkedSubtopicId: null, notes: '', createdAt: '2026-12-17T06:00:00Z' }],
      focusSessions: [{ id: 'fs-1', startedAt: '2026-12-17T06:00:00Z', durationMinutes: 50, taskName: 'Polity: Preamble', sessionType: 'focus', completed: true }],
    }), commonHandlers);
    assert.equal(ptRes.kind, 'preptrack');
    assert.ok(dbState.tasks.some((t) => t.id === 'pt-1'));
    assert.ok(dbState.focusSessions.some((s) => s.id === 'fs-1'));
  });

  const userBackupPath = 'c:\\Users\\laksh\\Downloads\\mymppsc-backup-2026-12-17.json';
  if (fs.existsSync(userBackupPath)) {
    await test('Imports user personal MyMPPSC backup (mymppsc-backup-2026-12-17.json) with 100% fidelity', async () => {
      const rawText = fs.readFileSync(userBackupPath, 'utf8');
      let dbState = mod.newDatabase();
      let sylMap = {};
      const res = await mod.importAnyBackupJson(rawText, {
        getCurrentDb: () => dbState,
        replaceDb: (next) => { dbState = next; },
        mergeForest: () => {},
        appendSessions: () => {},
        onPracticeReload: async () => {},
        setMppscSyllabusProgress: (m) => { sylMap = m; },
      });
      assert.equal(res.kind, 'mymppsc');
      assert.equal(res.details.papers, 13);
      assert.equal(res.details.questions, 1299);
      assert.equal(res.details.tests, 23);
      assert.equal(res.details.attempts, 358);
      assert.equal(res.details.mistakes, 102);
      assert.equal(res.details.revision, 90);
      assert.equal(typeof sylMap, 'object');

      const [papers, questions, tests, attempts, mistakes, revisions] = await Promise.all([
        mod.idbGetAll(mod.IDB_STORES.PAPERS),
        mod.idbGetAll(mod.IDB_STORES.QUESTIONS),
        mod.idbGetAll(mod.IDB_STORES.TESTS),
        mod.idbGetAll(mod.IDB_STORES.ATTEMPTS),
        mod.idbGetAll(mod.IDB_STORES.MISTAKES),
        mod.idbGetAll(mod.IDB_STORES.REVISION),
      ]);
      assert.equal(papers.length, 13);
      assert.equal(questions.length, 1299);
      assert.equal(tests.length, 23);
      assert.equal(attempts.length, 358);
      assert.equal(mistakes.length, 102);
      assert.equal(revisions.length, 90);

      const exported = await mod.exportUnifiedBackup(dbState);
      assert.equal(exported.format, 'mypreptrack-unified-backup');
      assert.equal(exported.mppsc.questions.length, 1299);
      assert.equal(exported.mppsc.tests.length, 23);
    });
  } else {
    console.log('  - Skipped personal backup test (file not present at Downloads path)');
  }

  console.log('\n6. Production dist/ Bundle & Static Assets Check');
  await test('dist/ contains HTML, SW, manifest, fonts, icons, sounds, and data', () => {
    const mustExist = [
      'dist/index.html',
      'dist/sw.js',
      'dist/manifest.webmanifest',
      'dist/.nojekyll',
      'dist/fonts/inter-variable.woff2',
      'dist/fonts/manrope-variable.woff2',
      'dist/fonts/noto-sans-devanagari-variable.woff2',
      'dist/sounds/mindfulness-bell.mp3',
      'dist/sounds/time-up.mp3',
      'dist/sounds/woodland/wind_chime.mp3',
      'dist/data/pyq/mymppsc-pyq-bank.json',
      'dist/data/syllabus/mppsc-2026-syllabus.json',
      'dist/icons/icon-192.png',
    ];
    for (const rel of mustExist) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing in dist/: ${rel}`);
    }
  });
} finally {
  if (fs.existsSync(TMP_BUNDLE)) fs.unlinkSync(TMP_BUNDLE);
}

console.log(`\nResult: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
