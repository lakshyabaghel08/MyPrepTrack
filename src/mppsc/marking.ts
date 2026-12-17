import type { BankPaper } from '../types';

export const SCHEME_SOURCE_BUILTIN = 'mppsc_builtin';

export const MPPSC_MARKING_SCHEMES = Object.freeze([
  {
    id: 'mppsc-sse-prelims-latest-practice',
    label: 'MPPSC latest prelims pattern (uniform practice scoring)',
    appliesFrom: 2013,
    appliesTo: null as number | null,
    exam_match: ['mppsc state service preliminary', 'mppsc prelims', 'mppsc state service'],
    marks_per_correct: 3,
    negative_marks_per_incorrect: 1,
    negative_marking_enabled: true,
    marks_for_unanswered: 0,
    duration_minutes: 120,
    original_question_count: 100,
    total_marks: 300,
    per_paper: {
      'GS-I': { marks_per_correct: 3, total_marks: 300, original_question_count: 100 },
      'GS-II': { marks_per_correct: 3, total_marks: 300, original_question_count: 100 },
    } as Record<string, { marks_per_correct: number; total_marks: number; original_question_count: number }>,
    qualifying: {
      paper_code: 'GS-II',
      percent: 33,
      reserved_percent: null as number | null,
      note: 'Paper-II (General Aptitude/CSAT) is qualifying in the latest reported pattern (33%). It does not affect the scoring of Paper-I.',
      confidence: 'reported',
    },
    source: 'Latest reported MPPSC State Service preliminary pattern: 3 marks per correct answer and 1 mark deducted per wrong answer; 100 questions × 3 marks = 300 marks in 120 minutes.',
    evidence: [
      'Free Press Journal, 14 April 2026 — 3R−1W negative marking model.',
      'Dainik Bhaskar English, 26 April 2026 — one-third deduction per wrong answer.',
    ],
    application_note: 'Applied uniformly to 2013-onward practice papers.',
  },
]);

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();

export function isMppscPrelimsPaper(paper: Partial<BankPaper> = {}) {
  const hay = `${norm(paper.exam)} ${norm(paper.paper_name)}`;
  if (!hay.trim() || hay.includes('demonstration')) return false;
  return hay.includes('mppsc') || hay.includes('madhya pradesh public service commission');
}

export function resolveMppscMarkingScheme(paper: Partial<BankPaper> = {}) {
  const year = Number(paper.year);
  if (!Number.isFinite(year)) return null;
  if (!isMppscPrelimsPaper(paper)) return null;
  const matches = MPPSC_MARKING_SCHEMES.filter(
    (s) => year >= s.appliesFrom && (s.appliesTo === null || year <= s.appliesTo),
  );
  if (!matches.length) return null;
  matches.sort((a, b) => b.appliesFrom - a.appliesFrom);
  const scheme = matches[0];
  const code = paper.paper_code ? String(paper.paper_code).toUpperCase() : null;
  const perPaper = code && scheme.per_paper ? scheme.per_paper[code] || null : null;
  const marksPerCorrect = perPaper?.marks_per_correct ?? scheme.marks_per_correct;
  const scale = scheme.marks_per_correct ? marksPerCorrect / scheme.marks_per_correct : 1;
  return {
    ...scheme,
    paper_code: code,
    marks_per_correct: marksPerCorrect,
    negative_marks_per_incorrect: scheme.negative_marking_enabled ? scheme.negative_marks_per_incorrect * scale : 0,
    total_marks: perPaper?.total_marks ?? scheme.total_marks,
    original_question_count: perPaper?.original_question_count ?? scheme.original_question_count,
    qualifying: scheme.qualifying && (!code || scheme.qualifying.paper_code === code) ? scheme.qualifying : null,
  };
}

export function schemeRules(scheme: ReturnType<typeof resolveMppscMarkingScheme>) {
  if (!scheme) return null;
  return {
    marks_per_correct: scheme.marks_per_correct,
    negative_marks_per_incorrect: scheme.negative_marking_enabled ? Math.abs(scheme.negative_marks_per_incorrect) : 0,
    negative_marking_enabled: Boolean(scheme.negative_marking_enabled),
    marks_for_unanswered: scheme.marks_for_unanswered || 0,
  };
}

export function describeScheme(scheme: ReturnType<typeof resolveMppscMarkingScheme>) {
  if (!scheme) return null;
  const bits = [`${scheme.label}: +${scheme.marks_per_correct} per correct`];
  bits.push(scheme.negative_marking_enabled ? `−${scheme.negative_marks_per_incorrect} per incorrect` : 'no negative marking');
  bits.push(`${scheme.marks_for_unanswered || 0} for unanswered`);
  if (scheme.total_marks) bits.push(`${scheme.total_marks} marks in ${scheme.duration_minutes || '—'} minutes`);
  return bits.join(', ');
}
