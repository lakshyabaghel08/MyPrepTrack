import type {
  AttemptOutcome,
  BankPaper,
  BankQuestion,
  PracticeConfidence,
  PracticeTest,
  QuestionResponse,
  ScoredQuestionRow,
  TestResult,
} from '../types';
import { round } from '../lib/id';
import { describeScheme, resolveMppscMarkingScheme, SCHEME_SOURCE_BUILTIN, schemeRules } from './marking';
import { answerIntegrity, effectiveAnswer } from './schema';

export const OUTCOMES = {
  CORRECT: 'correct' as const,
  INCORRECT: 'incorrect' as const,
  UNANSWERED: 'unanswered' as const,
  UNSCORED: 'unscored' as const,
};

export const isCancelledQuestion = (q: BankQuestion | undefined) =>
  Boolean(q?.is_cancelled || q?.metadata?.is_cancelled || q?.metadata?.cancelled);

export function sameAnswerSet(a: string[] | null | undefined, b: string[] | null | undefined): boolean {
  if (!a || !b) return false;
  const sa = Array.from(new Set(a.map((x) => String(x).toUpperCase()))).sort();
  const sb = Array.from(new Set(b.map((x) => String(x).toUpperCase()))).sort();
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

export function evaluateResponse(
  question: BankQuestion,
  response: Partial<QuestionResponse> | undefined,
  policy: 'verified_preferred' | 'supplied' | 'verified_only' = 'verified_preferred',
) {
  const integrity = answerIntegrity(question);
  if (isCancelledQuestion(question)) {
    return {
      outcome: OUTCOMES.UNSCORED,
      answer: null as string[] | null,
      basis: null as string | null,
      note: 'Cancelled question; excluded from evaluation and maximum marks.',
      integrity,
    };
  }
  const { answer, basis } = effectiveAnswer(question, policy);
  const selected = response?.selected && response.selected.length ? response.selected.slice().sort() : null;
  if (!selected) return { outcome: OUTCOMES.UNANSWERED, answer, basis, note: null as string | null, integrity };
  if (!answer || !answer.length) {
    return {
      outcome: OUTCOMES.UNSCORED,
      answer: null,
      basis: null,
      note: 'No usable answer key entry; excluded from scoring and accuracy.',
      integrity,
    };
  }
  const isSingleChoiceMultiKey = question?.question_type !== 'multiple_correct' && answer.length > 1;
  const isMatch = isSingleChoiceMultiKey
    ? (selected.length === 1 && answer.some((k) => k.toUpperCase() === selected[0].toUpperCase())) || sameAnswerSet(selected, answer)
    : sameAnswerSet(selected, answer);
  const outcome: AttemptOutcome = isMatch ? OUTCOMES.CORRECT : OUTCOMES.INCORRECT;
  let note: string | null = null;
  if (integrity.disputed) {
    note = `Answer key disputed${integrity.verified ? '; scored against your verified answer' : '; scored against stored key'}.`;
  } else if (basis === 'verified') {
    note = 'Scored against the verified answer.';
  }
  return { outcome, answer, basis, note, integrity };
}

export interface ResolvedScoringRules {
  rules: {
    marks_per_correct: number;
    negative_marks_per_incorrect: number;
    negative_marking_enabled: boolean;
    marks_for_unanswered: number;
  } | null;
  source: string;
  rulesSourceNote: string | null;
  schemeId?: string | null;
  schemeLabel?: string | null;
  qualifying?: unknown | null;
  needsConfiguration: boolean;
  warnings: string[];
}

export function resolveScoringRules({
  paper = null,
  override = null,
  defaults = null,
}: {
  paper?: BankPaper | null;
  override?: {
    source?: string;
    marksPerCorrect?: number;
    negativeMarksPerIncorrect?: number;
    negativeMarkingEnabled?: boolean;
    marksForUnanswered?: number;
    note?: string;
  } | null;
  defaults?: {
    marksPerCorrect: number;
    negativeMarksPerIncorrect: number;
    negativeMarkingEnabled: boolean;
    marksForUnanswered: number;
  } | null;
} = {}): ResolvedScoringRules {
  const warnings: string[] = [];
  if (override && override.source === 'custom') {
    return {
      rules: {
        marks_per_correct: Number(override.marksPerCorrect ?? 1),
        negative_marks_per_incorrect: override.negativeMarkingEnabled ? Math.abs(Number(override.negativeMarksPerIncorrect ?? 0)) : 0,
        negative_marking_enabled: Boolean(override.negativeMarkingEnabled),
        marks_for_unanswered: Number(override.marksForUnanswered ?? 0),
      },
      source: 'user_configured',
      rulesSourceNote: override.note || 'Custom rules configured for this test.',
      needsConfiguration: false,
      warnings,
    };
  }
  if (paper) {
    const s = paper.scoring || {};
    const scheme = resolveMppscMarkingScheme(paper);
    const storedUsable = s.rules_known && Number.isFinite(Number(s.marks_per_correct));
    if (storedUsable && (paper.user_scoring_override || !scheme || s.scheme_id === scheme.id)) {
      return {
        rules: {
          marks_per_correct: Number(s.marks_per_correct),
          negative_marks_per_incorrect: Number(s.negative_marks_per_incorrect) || 0,
          negative_marking_enabled: Boolean(s.negative_marking_enabled) || Number(s.negative_marks_per_incorrect) > 0,
          marks_for_unanswered: Number(s.marks_for_unanswered) || 0,
        },
        source: s.scheme_id === 'mppsc-sse-prelims-latest-practice' ? SCHEME_SOURCE_BUILTIN : 'paper_original',
        rulesSourceNote: s.rules_source || 'Scoring rules supplied with the paper metadata.',
        schemeId: s.scheme_id || scheme?.id || null,
        schemeLabel: scheme?.label || null,
        qualifying: scheme?.qualifying || null,
        needsConfiguration: false,
        warnings,
      };
    }
    if (scheme) {
      const rules = schemeRules(scheme);
      warnings.push(`Applied latest MPPSC practice pattern: ${describeScheme(scheme)}.`);
      return {
        rules,
        source: SCHEME_SOURCE_BUILTIN,
        rulesSourceNote: `${describeScheme(scheme)} (${scheme.id}).`,
        schemeId: scheme.id,
        schemeLabel: scheme.label,
        qualifying: scheme.qualifying || null,
        needsConfiguration: false,
        warnings,
      };
    }
    return {
      rules: null,
      source: 'unknown',
      rulesSourceNote: s.notes || null,
      needsConfiguration: true,
      warnings: [`Scoring rules for "${paper.paper_id}" are unknown; configure rules to score.`],
    };
  }
  const d = defaults || { marksPerCorrect: 3, negativeMarksPerIncorrect: 1, negativeMarkingEnabled: true, marksForUnanswered: 0 };
  return {
    rules: {
      marks_per_correct: d.marksPerCorrect,
      negative_marks_per_incorrect: d.negativeMarkingEnabled ? Math.abs(d.negativeMarksPerIncorrect) : 0,
      negative_marking_enabled: Boolean(d.negativeMarkingEnabled),
      marks_for_unanswered: d.marksForUnanswered,
    },
    source: 'app_default',
    rulesSourceNote: 'Default scoring rules from Settings.',
    needsConfiguration: false,
    warnings,
  };
}

export function marksFor(
  outcome: AttemptOutcome,
  rules: { marks_per_correct: number; negative_marks_per_incorrect: number; negative_marking_enabled: boolean; marks_for_unanswered: number },
): number {
  switch (outcome) {
    case 'correct': return rules.marks_per_correct;
    case 'incorrect': return rules.negative_marking_enabled ? -Math.abs(rules.negative_marks_per_incorrect) : 0;
    case 'unanswered': return rules.marks_for_unanswered || 0;
    default: return 0;
  }
}

export function scoreTest({
  test,
  questions,
  rules,
  policy = 'verified_preferred',
  unresolvedPolicy = 'supplied',
  answeredAt = null,
}: {
  test: PracticeTest;
  questions: Map<string, BankQuestion>;
  rules: NonNullable<ResolvedScoringRules['rules']>;
  policy?: 'verified_preferred' | 'supplied' | 'verified_only';
  unresolvedPolicy?: 'supplied' | 'verified' | 'exclude';
  answeredAt?: string | null;
}): TestResult {
  const perQuestion: ScoredQuestionRow[] = [];
  const counts = {
    total: 0, attempted: 0, correct: 0, incorrect: 0, unanswered: 0,
    unscored: 0, cancelled: 0, flagged: 0, lowConfidenceCorrect: 0, confidentIncorrect: 0,
  };
  const unscoredReasons: Array<{ question_id: string; reason: string }> = [];
  const unresolved: Array<Record<string, unknown>> = [];
  let score = 0;
  let negativeApplied = 0;
  const responses = test.responses || {};

  for (const questionId of test.question_ids || []) {
    const question = questions.get(questionId);
    const response = responses[questionId] || { selected: [], flagged: false, confidence: null, time_spent_ms: 0, revealed: false, answered_at: null, visits: 0 };
    counts.total += 1;
    if (response.flagged) counts.flagged += 1;

    if (!question) {
      counts.unscored += 1;
      unscoredReasons.push({ question_id: questionId, reason: 'Question record missing locally.' });
      perQuestion.push({ question_id: questionId, outcome: 'unscored', missing_question: true, selected: response.selected || [], answered: false });
      continue;
    }

    const cancelled = isCancelledQuestion(question);
    if (cancelled) counts.cancelled += 1;
    let evaluation = evaluateResponse(question, response, policy);
    const integrity = evaluation.integrity;
    const answered = Boolean(response.selected && response.selected.length);
    if (answered) counts.attempted += 1;

    let excludedForUnresolved = false;
    if (integrity.unresolved && answered) {
      unresolved.push({ question_id: questionId, supplied: integrity.supplied, verified: integrity.verified, resolved_by: evaluation.basis });
      if (unresolvedPolicy === 'exclude' || (unresolvedPolicy === 'verified' && evaluation.basis !== 'verified')) {
        excludedForUnresolved = true;
        evaluation = { ...evaluation, outcome: 'unscored', note: 'Excluded from scoring by unresolved-key policy.' };
      }
    }

    const marks = marksFor(evaluation.outcome, rules);
    if (evaluation.outcome !== 'unscored') {
      score += marks;
      if (marks < 0) negativeApplied += marks;
    } else {
      counts.unscored += 1;
      unscoredReasons.push({ question_id: questionId, reason: evaluation.note || 'Excluded from scoring.' });
    }

    if (evaluation.outcome === 'correct') counts.correct += 1;
    else if (evaluation.outcome === 'incorrect') counts.incorrect += 1;
    else if (evaluation.outcome === 'unanswered') counts.unanswered += 1;

    if (evaluation.outcome === 'correct' && (response.confidence === 'unsure' || response.confidence === 'guessed')) counts.lowConfidenceCorrect += 1;
    if (evaluation.outcome === 'incorrect' && response.confidence === 'confident') counts.confidentIncorrect += 1;

    perQuestion.push({
      question_id: questionId,
      question_number: question.question_number ?? null,
      subject: question.classification?.subject || 'Unclassified',
      topic: question.classification?.topic || null,
      subtopic: question.classification?.subtopic || null,
      paper_id: question.paper_id,
      selected: response.selected || [],
      answer: evaluation.answer,
      answer_basis: evaluation.basis,
      supplied_answer: integrity.supplied,
      verified_answer: integrity.verified,
      disputed: integrity.disputed,
      cancelled,
      outcome: evaluation.outcome,
      marks,
      answered,
      flagged: Boolean(response.flagged),
      confidence: response.confidence || null,
      time_spent_ms: Number(response.time_spent_ms) || 0,
      note: evaluation.note,
      has_explanation: Boolean(question.explanation),
      excluded_for_unresolved: excludedForUnresolved,
      demonstration: Boolean(question.is_demonstration),
    });
  }

  const scored = counts.correct + counts.incorrect;
  const scorableCount = Math.max(0, (test.question_ids || []).length - counts.cancelled);
  const maxMarks = round(scorableCount * rules.marks_per_correct, 4);
  const accuracy = scored ? counts.correct / scored : NaN;

  const byTopic = new Map<string, { subject: string; topic: string | null; total: number; correct: number; incorrect: number; unanswered: number; marks: number; time_spent_ms: number }>();
  for (const row of perQuestion) {
    if (row.outcome === 'unscored' || row.missing_question) continue;
    const key = `${row.subject}||${row.topic || ''}`;
    if (!byTopic.has(key)) byTopic.set(key, { subject: row.subject || 'Unclassified', topic: row.topic || null, total: 0, correct: 0, incorrect: 0, unanswered: 0, marks: 0, time_spent_ms: 0 });
    const b = byTopic.get(key)!;
    b.total += 1;
    if (row.outcome === 'correct') b.correct += 1;
    else if (row.outcome === 'incorrect') b.incorrect += 1;
    else if (row.outcome === 'unanswered') b.unanswered += 1;
    b.marks += row.marks || 0;
    b.time_spent_ms += row.time_spent_ms || 0;
  }

  const topicRows = Array.from(byTopic.values())
    .map((b) => ({ ...b, accuracy: b.correct + b.incorrect ? b.correct / (b.correct + b.incorrect) : NaN }))
    .sort((a, b) => (a.accuracy || 0) - (b.accuracy || 0));

  const confidenceMatrix: Record<string, { correct: number; incorrect: number; unanswered: number; unscored: number; total: number }> = {
    confident: { correct: 0, incorrect: 0, unanswered: 0, unscored: 0, total: 0 },
    unsure: { correct: 0, incorrect: 0, unanswered: 0, unscored: 0, total: 0 },
    guessed: { correct: 0, incorrect: 0, unanswered: 0, unscored: 0, total: 0 },
    none: { correct: 0, incorrect: 0, unanswered: 0, unscored: 0, total: 0 },
  };
  for (const row of perQuestion) {
    const key = (row.confidence as PracticeConfidence | null) || 'none';
    if (!confidenceMatrix[key]) continue;
    confidenceMatrix[key][row.outcome] += 1;
    confidenceMatrix[key].total += 1;
  }

  return {
    computed_at: answeredAt || new Date().toISOString(),
    scoring: { ...rules, source: test.config?.scoring?.source || null, rules_source_note: test.config?.scoring?.rulesSourceNote || null },
    counts,
    score: round(score, 4),
    max_marks: maxMarks,
    negative_marks_applied: round(negativeApplied, 4),
    accuracy: Number.isFinite(accuracy) ? round(accuracy, 4) : null,
    accuracy_note: counts.unscored ? `${counts.unscored} question(s) excluded from scoring.` : null,
    per_topic: topicRows,
    per_question: perQuestion,
    confidence_matrix: confidenceMatrix,
    unscored: unscoredReasons,
    unresolved_answers: unresolved,
    warnings: [
      ...(unresolved.length ? [`${unresolved.length} question(s) have an unresolved answer key.`] : []),
      ...(test.config?.warnings || []),
    ],
  };
}
