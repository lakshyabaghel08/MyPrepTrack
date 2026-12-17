import type { BankPaper, PracticeAttempt, PracticeMistake, PracticeRevision, QuestionIndexMeta } from '../types';
import { mean, median } from './util';
import { round } from '../lib/id';

export const MIN_SAMPLE_STRONG = 5;
export const MIN_SAMPLE_HINT = 3;

export interface DimensionStat {
  key: string;
  subject?: string;
  topic?: string;
  year?: string;
  paper_id?: string;
  label?: string;
  question_type?: string;
  available: number;
  attemptedUnique: number;
  attempts: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  scored: number;
  accuracy: number;
  firstAttemptAccuracy: number;
  coverage: number;
  avgTimeSec: number | null;
  verdict: 'insufficient evidence' | 'early indication' | 'strong' | 'developing' | 'weak';
}

export function buildBankAnalytics({
  metas,
  attempts,
  revisionRecords = [],
  mistakes = [],
  papers = new Map(),
}: {
  metas: QuestionIndexMeta[];
  attempts: PracticeAttempt[];
  revisionRecords?: PracticeRevision[];
  mistakes?: PracticeMistake[];
  papers?: Map<string, BankPaper>;
}) {
  const metaById = new Map(metas.map((m) => [m.id, m]));
  const available = metaById.size;
  const attemptedIds = new Set(attempts.map((a) => a.question_id));
  const attemptedInBank = new Set(attempts.map((a) => a.question_id).filter((id) => metaById.has(id)));
  const firstAttempts = attempts.filter((a) => a.is_first_attempt);
  const firstScored = firstAttempts.filter((a) => a.outcome === 'correct' || a.outcome === 'incorrect');

  const counts = {
    availableQuestions: available,
    attemptedUnique: attemptedIds.size,
    attemptedInBank: attemptedInBank.size,
    totalAttempts: attempts.length,
    repeatAttempts: Math.max(0, attempts.length - attemptedIds.size),
    correct: attempts.filter((a) => a.outcome === 'correct').length,
    incorrect: attempts.filter((a) => a.outcome === 'incorrect').length,
    unanswered: attempts.filter((a) => a.outcome === 'unanswered').length,
    unscored: attempts.filter((a) => a.outcome === 'unscored').length,
    flagged: attempts.filter((a) => a.flagged).length,
    coverage: available ? attemptedInBank.size / available : 0,
  };

  const accuracy = {
    all: counts.correct + counts.incorrect ? counts.correct / (counts.correct + counts.incorrect) : NaN,
    firstAttempt: firstScored.length ? firstScored.filter((a) => a.outcome === 'correct').length / firstScored.length : NaN,
    firstAttemptSample: firstScored.length,
  };

  const buildDim = (
    keyFn: (m: { subject?: string | null; topic?: string | null; year?: unknown; paper_id?: string | null; question_type?: string }) => string,
    labelFn: (m: { subject?: string | null; topic?: string | null; year?: unknown; paper_id?: string | null; question_type?: string }) => Partial<DimensionStat>,
  ): DimensionStat[] => {
    const rows = new Map<string, DimensionStat & { _ids: Set<string>; _timeMs: number; _timed: number; _faCorrect: number; _faScored: number }>();
    const ensure = (key: string, sample: Parameters<typeof labelFn>[0]) => {
      if (!rows.has(key)) {
        rows.set(key, {
          key,
          ...labelFn(sample),
          available: 0,
          attemptedUnique: 0,
          attempts: 0,
          correct: 0,
          incorrect: 0,
          unanswered: 0,
          scored: 0,
          accuracy: NaN,
          firstAttemptAccuracy: NaN,
          coverage: 0,
          avgTimeSec: null,
          verdict: 'insufficient evidence',
          _ids: new Set(),
          _timeMs: 0,
          _timed: 0,
          _faCorrect: 0,
          _faScored: 0,
        });
      }
      return rows.get(key)!;
    };
    for (const m of metas) ensure(keyFn(m), m).available += 1;
    for (const a of attempts) {
      const m = metaById.get(a.question_id);
      const sample = m || a;
      const row = ensure(keyFn(sample), sample);
      row.attempts += 1;
      row._ids.add(a.question_id);
      if (a.outcome === 'correct') row.correct += 1;
      else if (a.outcome === 'incorrect') row.incorrect += 1;
      else if (a.outcome === 'unanswered') row.unanswered += 1;
      if (a.is_first_attempt && (a.outcome === 'correct' || a.outcome === 'incorrect')) {
        row._faScored += 1;
        if (a.outcome === 'correct') row._faCorrect += 1;
      }
      if (a.time_spent_ms) {
        row._timeMs += a.time_spent_ms;
        row._timed += 1;
      }
    }
    return Array.from(rows.values())
      .map((r) => {
        const scored = r.correct + r.incorrect;
        const acc = scored ? r.correct / scored : NaN;
        const faAcc = r._faScored ? r._faCorrect / r._faScored : NaN;
        const verdict: DimensionStat['verdict'] =
          scored < MIN_SAMPLE_HINT
            ? 'insufficient evidence'
            : scored < MIN_SAMPLE_STRONG
              ? 'early indication'
              : acc >= 0.75
                ? 'strong'
                : acc < 0.5
                  ? 'weak'
                  : 'developing';
        return {
          key: r.key,
          subject: r.subject,
          topic: r.topic,
          year: r.year,
          paper_id: r.paper_id,
          label: r.label,
          question_type: r.question_type,
          available: r.available,
          attemptedUnique: r._ids.size,
          attempts: r.attempts,
          correct: r.correct,
          incorrect: r.incorrect,
          unanswered: r.unanswered,
          scored,
          accuracy: acc,
          firstAttemptAccuracy: faAcc,
          coverage: r.available ? r._ids.size / r.available : 0,
          avgTimeSec: r._timed ? round(r._timeMs / r._timed / 1000, 1) : null,
          verdict,
        };
      })
      .sort((a, b) => b.available - a.available);
  };

  const bySubject = buildDim((m) => m.subject || 'Unclassified', (m) => ({ subject: m.subject || 'Unclassified' }));
  const byTopic = buildDim(
    (m) => `${m.subject || 'Unclassified'}||${m.topic || 'Unclassified'}`,
    (m) => ({ subject: m.subject || 'Unclassified', topic: m.topic || 'Unclassified' }),
  );
  const byYear = buildDim((m) => String(m.year ?? 'unknown'), (m) => ({ year: String(m.year ?? 'unknown') }));
  const byPaper = buildDim(
    (m) => m.paper_id || 'unknown',
    (m) => {
      const p = m.paper_id ? papers.get(m.paper_id) : undefined;
      return { paper_id: m.paper_id || 'unknown', label: p ? `${p.paper_name || p.paper_id} (${p.year ?? ''})` : (m.paper_id || 'unknown') };
    },
  );
  const byType = buildDim((m) => m.question_type || 'other', (m) => ({ question_type: m.question_type || 'other' }));

  const timed = attempts.filter((a) => a.time_spent_ms > 0);
  const time = {
    avgSec: timed.length ? round(mean(timed.map((a) => a.time_spent_ms / 1000)), 1) : null,
    medianSec: timed.length ? round(median(timed.map((a) => a.time_spent_ms / 1000)), 1) : null,
    slowest: timed
      .slice()
      .sort((a, b) => b.time_spent_ms - a.time_spent_ms)
      .slice(0, 10)
      .map((a) => ({ question_id: a.question_id, seconds: round(a.time_spent_ms / 1000, 1), outcome: a.outcome, subject: a.subject, topic: a.topic })),
  };

  const openMistakes = mistakes.filter((m) => m.status === 'open' && metaById.has(m.question_id));
  const weakTopics = byTopic.filter((t) => t.scored >= MIN_SAMPLE_STRONG && t.accuracy < 0.6).sort((a, b) => a.accuracy - b.accuracy);
  const strongTopics = byTopic.filter((t) => t.scored >= MIN_SAMPLE_STRONG && t.accuracy >= 0.75).sort((a, b) => b.accuracy - a.accuracy);

  const today = new Date().toISOString().slice(0, 10);
  const dueRevisions = revisionRecords.filter((r) => metaById.has(r.question_id) && r.next_due <= today);

  // Subject x Year count matrix for bank distribution
  const years = Array.from(new Set(metas.map((m) => String(m.year ?? '')))).filter(Boolean).sort();
  const matrix = bySubject.map((s) => {
    const rowCounts: Record<string, number> = {};
    for (const y of years) rowCounts[y] = 0;
    for (const m of metas) {
      if ((m.subject || 'Unclassified') === s.subject && m.year) {
        const y = String(m.year);
        rowCounts[y] = (rowCounts[y] || 0) + 1;
      }
    }
    return { subject: s.subject || 'Unclassified', total: s.available, byYear: rowCounts };
  });

  return {
    counts,
    accuracy,
    bySubject,
    byTopic,
    byYear,
    byPaper,
    byType,
    time,
    weakTopics,
    strongTopics,
    openMistakesCount: openMistakes.length,
    dueRevisionsCount: dueRevisions.length,
    years,
    matrix,
  };
}
