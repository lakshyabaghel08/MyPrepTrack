import type {
  BankPaper,
  BankQuestion,
  PracticeExamId,
  PracticeSettings,
  PracticeTest,
  QuestionIndexMeta,
  QuestionResponse,
  TestKind,
} from '../types';
import { uid } from '../lib/id';
import { DEFAULT_PRACTICE_SETTINGS, FIXED_TEST_RULES, IDB_STORES, NON_SHUFFLEABLE_TYPES } from './constants';
import { idbGet, idbGetAll, idbPut } from './idb';
import { recordPracticeAttempts } from './attempts';
import { resolveScoringRules, scoreTest } from './scoring';
import { makeRng, shuffle } from './util';

export const TEST_KINDS: Record<TestKind, string> = {
  pyq_full: 'Previous-year paper simulation',
  topic: 'Topic practice',
  custom: 'Custom test',
  smart: 'Smart practice',
  mistake_retry: 'Mistake retry',
  revision: 'Revision retry',
};

export function buildPracticeTest({
  examTrack = 'mppsc',
  kind,
  label,
  paper = null,
  questionIds,
  questionMetas = [],
  config = {},
  orderSource = 'as_selected',
  selectionNotes = [],
  settings = DEFAULT_PRACTICE_SETTINGS,
  seed = null,
}: {
  examTrack?: PracticeExamId;
  kind: TestKind;
  label: string;
  paper?: BankPaper | null;
  questionIds: string[];
  questionMetas?: QuestionIndexMeta[];
  config?: {
    durationMinutes?: number | null;
    feedbackMode?: 'exam' | 'learning';
    randomizeOptions?: boolean;
    randomizeQuestions?: boolean;
    usePaperRules?: boolean;
    language?: 'en' | 'hi';
    showTimer?: boolean;
    allowPause?: boolean;
    autoSubmitOnExpiry?: boolean;
    scoring?: {
      source?: string;
      marksPerCorrect?: number;
      negativeMarksPerIncorrect?: number;
      negativeMarkingEnabled?: boolean;
      marksForUnanswered?: number;
      note?: string;
    };
  };
  orderSource?: string;
  selectionNotes?: string[];
  settings?: PracticeSettings;
  seed?: number | null;
}): PracticeTest {
  const scoringCfg = config.scoring;
  const resolved = resolveScoringRules({
    paper: config.usePaperRules === false ? null : paper,
    override: scoringCfg?.source === 'custom' ? scoringCfg : null,
    defaults: settings.defaultScoring,
  });

  const durationMinutes = config.durationMinutes !== undefined ? config.durationMinutes : paper ? paper.duration_minutes ?? null : null;
  const seedVal = seed ?? Math.floor(Math.random() * 2147483647) + 1;
  const randomizeOptions = Boolean(config.randomizeOptions);
  const optionOrder: Record<string, string[] | null> = {};
  if (randomizeOptions) {
    for (const id of questionIds) {
      const meta = questionMetas.find((m) => m.id === id);
      if (NON_SHUFFLEABLE_TYPES.has(meta?.question_type || 'single_correct')) continue;
      optionOrder[id] = null;
    }
  }

  const now = new Date().toISOString();
  return {
    id: uid('test'),
    exam_track: examTrack,
    kind,
    label,
    paper_id: paper ? paper.paper_id : null,
    paper_snapshot: paper
      ? {
          paper_id: paper.paper_id,
          exam: paper.exam,
          year: paper.year,
          paper_name: paper.paper_name,
          paper_code: paper.paper_code,
          set_code: paper.set_code,
          original_question_count: paper.original_question_count,
          duration_minutes: paper.duration_minutes,
          total_marks: paper.total_marks,
          scoring: paper.scoring,
          is_demonstration: paper.is_demonstration,
          placeholder: Boolean(paper.placeholder),
          original_order_preserved: Boolean(paper.original_order_preserved),
        }
      : null,
    question_ids: questionIds.slice(),
    order_source: orderSource,
    created_at: now,
    started_at: null,
    submitted_at: null,
    updated_at: now,
    status: 'in_progress',
    language: config.language || settings.language || 'en',
    responses: {},
    option_order: optionOrder,
    current_index: 0,
    config: {
      duration_minutes: durationMinutes,
      feedback_mode: config.feedbackMode || settings.feedbackMode || 'exam',
      confidence: FIXED_TEST_RULES.confidence,
      randomize_options: randomizeOptions,
      randomize_questions: Boolean(config.randomizeQuestions),
      usePaperRules: config.usePaperRules !== false,
      scoring: {
        source: resolved.source,
        rules: resolved.rules,
        rulesSourceNote: resolved.rulesSourceNote,
        schemeId: resolved.schemeId || null,
        schemeLabel: resolved.schemeLabel || null,
        qualifying: resolved.qualifying || null,
        needsConfiguration: resolved.needsConfiguration,
      },
      answer_policy: FIXED_TEST_RULES.answerPolicy,
      unresolved_policy: FIXED_TEST_RULES.unresolvedPolicy,
      show_timer: config.showTimer ?? settings.showTimer,
      allow_pause: config.allowPause ?? settings.allowPause,
      auto_submit_on_expiry: config.autoSubmitOnExpiry ?? settings.autoSubmitOnExpiry,
      seed: seedVal,
      warnings: resolved.warnings,
      selection_notes: selectionNotes,
      is_authentic_paper: Boolean(paper && !paper.placeholder && kind === 'pyq_full'),
    },
    timer: {
      running: false,
      remaining_seconds: durationMinutes === null ? null : Math.round(durationMinutes * 60),
      last_tick_at: null,
    },
    elapsed_seconds: 0,
    result: null,
  };
}

export async function savePracticeTest(test: PracticeTest): Promise<PracticeTest> {
  test.updated_at = new Date().toISOString();
  await idbPut(IDB_STORES.TESTS, test);
  return test;
}

export async function createPracticeTest(args: Parameters<typeof buildPracticeTest>[0]): Promise<PracticeTest> {
  const test = buildPracticeTest(args);
  await savePracticeTest(test);
  return test;
}

export async function loadPracticeTest(id: string): Promise<PracticeTest | undefined> {
  return idbGet<PracticeTest>(IDB_STORES.TESTS, id);
}

export async function listPracticeTests(examTrack?: PracticeExamId): Promise<PracticeTest[]> {
  const rows = await idbGetAll<PracticeTest>(IDB_STORES.TESTS);
  return (examTrack ? rows.filter((t) => (t.exam_track || 'mppsc') === examTrack) : rows).sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
}

export function optionOrderFor(test: PracticeTest, question: BankQuestion): string[] {
  const type = question.question_type || 'single_correct';
  const keys = (Object.values(question.language_variants || {})[0]?.options || []).map((o) => o.key);
  if (!test.config.randomize_options || NON_SHUFFLEABLE_TYPES.has(type)) return keys;
  const cached = test.option_order[question.id];
  if (Array.isArray(cached)) return cached;
  let h = 2166136261;
  const s = `${test.id}:${question.id}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const shuffled = shuffle(keys, makeRng(h >>> 0));
  test.option_order[question.id] = shuffled;
  return shuffled;
}

export async function submitPracticeTest({
  test,
  questions,
  metaIndex,
  settings = DEFAULT_PRACTICE_SETTINGS,
  auto = false,
}: {
  test: PracticeTest;
  questions: Map<string, BankQuestion>;
  metaIndex: Map<string, QuestionIndexMeta>;
  settings?: PracticeSettings;
  auto?: boolean;
}) {
  const rules = test.config.scoring?.rules;
  if (!rules) throw new Error('Test has no scoring rules configured.');
  const result = scoreTest({
    test,
    questions,
    rules,
    policy: test.config.answer_policy || 'verified_preferred',
    unresolvedPolicy: test.config.unresolved_policy || 'supplied',
  });
  result.auto_submitted = auto;
  result.rules_description = test.config.scoring?.rulesSourceNote || null;

  test.status = 'submitted';
  test.submitted_at = result.computed_at;
  test.result = result;
  test.timer.running = false;
  await savePracticeTest(test);

  const recorded = await recordPracticeAttempts({ test, result, questions, metaIndex, settings });
  return { test, result, recorded };
}

export function testProgress(test: PracticeTest) {
  const total = test.question_ids.length;
  let answered = 0;
  let flagged = 0;
  for (const id of test.question_ids) {
    const r: QuestionResponse | undefined = test.responses[id];
    if (r?.selected?.length) answered += 1;
    if (r?.flagged) flagged += 1;
  }
  return { total, answered, unanswered: total - answered, flagged };
}
