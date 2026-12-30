import type { PracticeAttempt, PracticeRevision, PracticeSettings, QuestionIndexMeta } from '../types';
import { clamp, round } from '../lib/id';
import { DEFAULT_PRACTICE_SETTINGS } from './constants';
import { makeRng, shuffle } from './util';

export interface QuestionAttemptSummary {
  question_id: string;
  attempts: number;
  correct: number;
  incorrect: number;
  skipped: number;
  flagged: number;
  lowConfidenceCorrect: number;
  firstOutcome: string | null;
  lastOutcome: string | null;
  lastAttemptAt: string | null;
  everIncorrect: boolean;
  everSkipped: boolean;
  everFlagged: boolean;
  everCorrect: boolean;
  totalTimeMs: number;
  subject: string | null;
  topic: string | null;
}

export function buildAttemptSummary(attempts: PracticeAttempt[]): Map<string, QuestionAttemptSummary> {
  const map = new Map<string, QuestionAttemptSummary>();
  for (const a of attempts) {
    let row = map.get(a.question_id);
    if (!row) {
      row = {
        question_id: a.question_id,
        attempts: 0,
        correct: 0,
        incorrect: 0,
        skipped: 0,
        flagged: 0,
        lowConfidenceCorrect: 0,
        firstOutcome: null,
        lastOutcome: null,
        lastAttemptAt: null,
        everIncorrect: false,
        everSkipped: false,
        everFlagged: false,
        everCorrect: false,
        totalTimeMs: 0,
        subject: a.subject,
        topic: a.topic,
      };
      map.set(a.question_id, row);
    }
    row.attempts += 1;
    row.totalTimeMs += a.time_spent_ms || 0;
    if (a.outcome === 'correct') { row.correct += 1; row.everCorrect = true; }
    else if (a.outcome === 'incorrect') { row.incorrect += 1; row.everIncorrect = true; }
    else if (a.outcome === 'unanswered') { row.skipped += 1; row.everSkipped = true; }
    if (a.flagged) { row.flagged += 1; row.everFlagged = true; }
    if (a.outcome === 'correct' && (a.confidence === 'unsure' || a.confidence === 'guessed')) row.lowConfidenceCorrect += 1;
    if (!row.firstOutcome) row.firstOutcome = a.outcome;
    row.lastOutcome = a.outcome;
    row.lastAttemptAt = a.created_at;
  }
  return map;
}

export interface MetaFilterOptions {
  paperId?: string | null;
  year?: string | number | null;
  subject?: string | null;
  subjects?: string[];
  topic?: string | null;
  topics?: string[];
  subtopic?: string | null;
  questionType?: string | null;
  language?: string | null;
  excludeDemonstration?: boolean;
  onlyWithExplanation?: boolean;
  onlyMissingAnswers?: boolean;
  onlyDisputed?: boolean;
  attemptState?: string | null;
  search?: string | null;
  idsOnly?: Set<string> | null;
}

export function filterMetas(
  metas: Iterable<QuestionIndexMeta>,
  f: MetaFilterOptions = {},
  attemptSummary: Map<string, QuestionAttemptSummary> = new Map(),
): QuestionIndexMeta[] {
  const out: QuestionIndexMeta[] = [];
  const search = (f.search || '').trim().toLowerCase();
  const clean = (v: unknown) => (v === undefined || v === null || v === '' || v === 'all' ? null : String(v));
  const paperId = clean(f.paperId);
  const year = clean(f.year);
  const subjectSet = f.subjects?.length ? new Set(f.subjects) : null;
  const topicSet = f.topics?.length ? new Set(f.topics) : null;

  for (const meta of metas) {
    if (paperId && meta.paper_id !== paperId) continue;
    if (year && String(meta.year) !== year) continue;
    if (subjectSet && !subjectSet.has(meta.subject || 'Unclassified')) continue;
    if (f.subject && f.subject !== 'all' && (meta.subject || 'Unclassified') !== f.subject) continue;
    if (topicSet && !topicSet.has(`${meta.subject || 'Unclassified'}||${meta.topic || 'Unclassified'}`)) continue;
    if (f.topic && f.topic !== 'all' && (meta.topic || 'Unclassified') !== f.topic) continue;
    if (f.subtopic && f.subtopic !== 'all' && (meta.subtopic || '') !== f.subtopic) continue;
    if (f.questionType && f.questionType !== 'all' && meta.question_type !== f.questionType) continue;
    if (f.language && f.language !== 'all' && !meta.langs.includes(f.language)) continue;
    if (f.excludeDemonstration && meta.demonstration) continue;
    if (f.onlyWithExplanation && !meta.hasExplanation) continue;
    if (f.onlyMissingAnswers && !(meta.needsAttention && !meta.hasSuppliedAnswer)) continue;
    if (f.onlyDisputed && !meta.disputed) continue;

    const summary = attemptSummary.get(meta.id);
    const attempted = Boolean(summary && summary.attempts);
    switch (f.attemptState) {
      case 'unseen': if (attempted) continue; break;
      case 'attempted': if (!attempted) continue; break;
      case 'incorrect': if (!summary?.everIncorrect) continue; break;
      case 'skipped': if (!summary?.everSkipped) continue; break;
      case 'flagged': if (!summary?.everFlagged) continue; break;
      case 'low_confidence_correct': if (!summary?.lowConfidenceCorrect) continue; break;
      case 'ever_correct': if (!summary?.everCorrect) continue; break;
      default: break;
    }
    if (f.idsOnly && !f.idsOnly.has(meta.id)) continue;
    if (search) {
      const hay = `${meta.id} ${meta.subject} ${meta.topic || ''} ${meta.stemPreview}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }
    out.push(meta);
  }
  return out;
}

export function weaknessScore(meta: QuestionIndexMeta, attemptSummary: Map<string, QuestionAttemptSummary>): number {
  const s = attemptSummary.get(meta.id);
  if (!s || !s.attempts) return 55;
  const scored = s.correct + s.incorrect;
  const accuracy = scored ? s.correct / scored : 0.5;
  const evidence = clamp(scored / 5, 0, 1);
  let score = (1 - accuracy) * 100 * (0.5 + 0.5 * evidence);
  score += s.incorrect * 6 + s.skipped * 4 + s.lowConfidenceCorrect * 5;
  if (s.lastOutcome === 'incorrect') score += 10;
  if (meta.disputed) score += 4;
  return round(score, 2);
}

export function selectQuestions(
  candidates: QuestionIndexMeta[],
  opts: {
    count?: number;
    strategy?: 'random' | 'weakest-first' | 'least-attempted' | 'smart';
    attemptSummary?: Map<string, QuestionAttemptSummary>;
    repeatPolicy?: PracticeSettings['repeatPolicy'];
    seed?: number;
  } = {},
) {
  const {
    count = 20,
    strategy = 'random',
    attemptSummary = new Map(),
    repeatPolicy = DEFAULT_PRACTICE_SETTINGS.repeatPolicy,
    seed = Date.now() % 2147483647,
  } = opts;
  const rng = makeRng(seed);
  let ordered = candidates.slice();
  if (strategy === 'weakest-first' || strategy === 'smart') {
    ordered.sort((a, b) => weaknessScore(b, attemptSummary) - weaknessScore(a, attemptSummary));
  } else if (strategy === 'least-attempted') {
    ordered.sort((a, b) => (attemptSummary.get(a.id)?.attempts || 0) - (attemptSummary.get(b.id)?.attempts || 0));
  } else {
    ordered = shuffle(ordered, rng);
  }

  const cooldownMs = (repeatPolicy.cooldownDays ?? 3) * 86400000;
  const now = Date.now();
  const fresh: QuestionIndexMeta[] = [];
  const cooling: QuestionIndexMeta[] = [];
  const repeats: QuestionIndexMeta[] = [];
  for (const meta of ordered) {
    const s = attemptSummary.get(meta.id);
    if (!s || !s.attempts) fresh.push(meta);
    else if (s.lastAttemptAt && now - new Date(s.lastAttemptAt).getTime() < cooldownMs) cooling.push(meta);
    else repeats.push(meta);
  }

  const chosen: QuestionIndexMeta[] = [];
  const push = (list: QuestionIndexMeta[], limit: number) => {
    for (const m of list) {
      if (chosen.length >= limit) break;
      if (!chosen.some((c) => c.id === m.id)) chosen.push(m);
    }
  };
  const target = Math.min(count, candidates.length);
  const notes: string[] = [];
  if (repeatPolicy.preferUnseen !== false) {
    const unseenTarget = Math.round(target * clamp(repeatPolicy.unseenRatio ?? 0.7, 0, 1));
    push(fresh, unseenTarget);
    if (chosen.length) notes.push(`${chosen.length} unseen question(s) selected first.`);
    push(repeats, target);
    push(cooling, target);
    if (chosen.length < target) push(fresh, target);
  } else {
    push(ordered, target);
  }
  return { selected: chosen.slice(0, target), notes, seed };
}

export const SMART_BUCKETS = [
  { id: 'revision_due', label: 'Due for revision', weight: 0.25, why: 'Questions whose adaptive revision date has arrived or passed.' },
  { id: 'repeated_mistakes', label: 'Repeated mistakes', weight: 0.25, why: 'Questions answered incorrectly, weighted towards repeated errors.' },
  { id: 'unseen', label: 'Unseen coverage', weight: 0.2, why: 'Questions never attempted yet to widen coverage.' },
  { id: 'skipped', label: 'Previously skipped', weight: 0.1, why: 'Questions left unanswered previously.' },
  { id: 'weak_topics', label: 'Weak topics', weight: 0.1, why: 'Topics with lower accuracy on a usable sample.' },
  { id: 'under_practised', label: 'Under-practised topics', weight: 0.1, why: 'Topics with low coverage relative to available questions.' },
] as const;

export function smartPracticePlan({
  metas,
  attemptSummary,
  revisionRecords,
  count = 20,
  seed = Date.now() % 2147483647,
  includeDemonstration = false,
  respectCooldown = true,
  repeatPolicy = DEFAULT_PRACTICE_SETTINGS.repeatPolicy,
}: {
  metas: QuestionIndexMeta[];
  attemptSummary: Map<string, QuestionAttemptSummary>;
  revisionRecords: PracticeRevision[];
  count?: number;
  seed?: number;
  includeDemonstration?: boolean;
  respectCooldown?: boolean;
  repeatPolicy?: PracticeSettings['repeatPolicy'];
}) {
  const rng = makeRng(seed);
  const today = new Date().toISOString().slice(0, 10);
  const byId = new Map(metas.map((m) => [m.id, m]));
  const allCandidates = metas.filter((m) => !m.revision_excluded && (includeDemonstration || !m.demonstration));

  const cooldownMs = (repeatPolicy.cooldownDays ?? 3) * 86400000;
  const coolingIds = new Set(
    Array.from(attemptSummary.entries())
      .filter(([, s]) => s.lastAttemptAt && Date.now() - new Date(s.lastAttemptAt).getTime() < cooldownMs)
      .map(([id]) => id),
  );
  const candidates = respectCooldown ? allCandidates.filter((m) => !coolingIds.has(m.id)) : allCandidates;
  const coveragePool = candidates.length ? candidates : allCandidates;

  const revisionDue = revisionRecords
    .filter((r) => r.next_due && r.next_due <= today && byId.has(r.question_id) && !byId.get(r.question_id)!.revision_excluded)
    .map((r) => byId.get(r.question_id)!);

  const mistakes = allCandidates
    .filter((m) => attemptSummary.get(m.id)?.everIncorrect)
    .sort((a, b) => (attemptSummary.get(b.id)?.incorrect || 0) - (attemptSummary.get(a.id)?.incorrect || 0));

  const skipped = allCandidates.filter((m) => attemptSummary.get(m.id)?.everSkipped);
  const unseen = shuffle(
    coveragePool.filter((m) => !attemptSummary.get(m.id)?.attempts),
    rng,
  );

  // Compute weak & under-practised topics
  const topicStats = new Map<string, { total: number; attempted: number; correct: number; scored: number }>();
  for (const m of allCandidates) {
    const k = `${m.subject}||${m.topic || ''}`;
    if (!topicStats.has(k)) topicStats.set(k, { total: 0, attempted: 0, correct: 0, scored: 0 });
    const row = topicStats.get(k)!;
    row.total += 1;
    const s = attemptSummary.get(m.id);
    if (s?.attempts) {
      row.attempted += 1;
      row.correct += s.correct;
      row.scored += s.correct + s.incorrect;
    }
  }

  const weakTopicKeys = new Set(
    Array.from(topicStats.entries())
      .filter(([, r]) => r.scored >= 3 && r.correct / r.scored < 0.6)
      .sort((a, b) => a[1].correct / a[1].scored - b[1].correct / b[1].scored)
      .slice(0, 8)
      .map(([k]) => k),
  );
  const underPractisedKeys = new Set(
    Array.from(topicStats.entries())
      .filter(([, r]) => r.total >= 3 && r.attempted / r.total < 0.35)
      .sort((a, b) => a[1].attempted / a[1].total - b[1].attempted / b[1].total)
      .slice(0, 8)
      .map(([k]) => k),
  );

  const weakQuestions = shuffle(
    coveragePool.filter((m) => weakTopicKeys.has(`${m.subject}||${m.topic || ''}`)),
    rng,
  );
  const underPractised = shuffle(
    coveragePool.filter((m) => underPractisedKeys.has(`${m.subject}||${m.topic || ''}`)),
    rng,
  );

  const pools: Record<string, QuestionIndexMeta[]> = {
    revision_due: revisionDue,
    repeated_mistakes: mistakes,
    unseen,
    skipped,
    weak_topics: weakQuestions,
    under_practised: underPractised,
  };

  const chosen: QuestionIndexMeta[] = [];
  const chosenIds = new Set<string>();
  const allocations: Array<{ id: string; label: string; why: string; picked: number; available: number }> = [];

  for (const bucket of SMART_BUCKETS) {
    const quota = Math.max(1, Math.round(count * bucket.weight));
    let picked = 0;
    for (const q of pools[bucket.id] || []) {
      if (chosen.length >= count || picked >= quota) break;
      if (chosenIds.has(q.id)) continue;
      chosenIds.add(q.id);
      chosen.push(q);
      picked += 1;
    }
    allocations.push({ id: bucket.id, label: bucket.label, why: bucket.why, picked, available: pools[bucket.id]?.length || 0 });
  }

  // Fill remainder from unseen, then whole pool
  for (const q of [...unseen, ...shuffle(coveragePool, rng)]) {
    if (chosen.length >= count) break;
    if (chosenIds.has(q.id)) continue;
    chosenIds.add(q.id);
    chosen.push(q);
  }

  return {
    selected: chosen.slice(0, count),
    allocations,
    notes: allocations.filter((a) => a.picked > 0).map((a) => `${a.picked} from ${a.label.toLowerCase()}`),
    seed,
  };
}

export function arrangeForPaper(metas: QuestionIndexMeta[]): QuestionIndexMeta[] {
  return metas.slice().sort((a, b) => {
    const ya = Number(a.year ?? 0);
    const yb = Number(b.year ?? 0);
    if (ya !== yb) return yb - ya;
    const pa = String(a.paper_id ?? '');
    const pb = String(b.paper_id ?? '');
    if (pa !== pb) return pa.localeCompare(pb);
    return Number(a.question_number ?? 0) - Number(b.question_number ?? 0);
  });
}
