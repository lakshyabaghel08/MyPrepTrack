import type { BankPaper, BankQuestion, PracticeExamId } from '../types';
import { SUPPORTED_SCHEMA_MAJOR, SUPPORTED_SCHEMA_VERSIONS } from './constants';
import { normalisePaper, normaliseQuestion, type ValidationIssue } from './schema';
import { jaccard, shingles, tokenSet, uniq } from './util';

export const ISSUE_LIMIT = 300;

function push(list: ValidationIssue[], issue: ValidationIssue) {
  if (list.length < ISSUE_LIMIT) list.push(issue);
  else if (list.length === ISSUE_LIMIT) {
    list.push({ code: 'truncated', severity: 'info', message: `Further issues omitted (limit ${ISSUE_LIMIT}).` });
  }
}

export interface ValidationReport {
  ok: boolean;
  fatal: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
  papers: BankPaper[];
  questions: BankQuestion[];
  rejected: Array<{ id: string; index: number; reason: string }>;
  duplicateIds: string[];
  duplicatePaperIds: string[];
  nearDuplicates: Array<{ a: string; b: string; similarity: number; basis: string }>;
  placeholderPapers: string[];
  stats: Record<string, unknown> | null;
  meta: {
    bankId: string | null;
    bankName: string | null;
    schemaVersion: string | null;
    demoFlag: boolean;
    examTrack: PracticeExamId;
    generator: unknown;
    provenance: unknown;
    generatedAt: unknown;
  };
}

export function validateBank(
  rawInput: unknown,
  opts: { nearDuplicateThreshold?: number; examTrack?: PracticeExamId } = {},
): ValidationReport {
  const nearThreshold = opts.nearDuplicateThreshold ?? 0.62;
  const examTrack: PracticeExamId = opts.examTrack ?? 'mppsc';
  const fatal: ValidationIssue[] = [];
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const infos: ValidationIssue[] = [];

  const report: ValidationReport = {
    ok: false,
    fatal,
    errors,
    warnings,
    infos,
    papers: [],
    questions: [],
    rejected: [],
    duplicateIds: [],
    duplicatePaperIds: [],
    nearDuplicates: [],
    placeholderPapers: [],
    stats: null,
    meta: { bankId: null, bankName: null, schemaVersion: null, demoFlag: false, examTrack, generator: null, provenance: null, generatedAt: null },
  };

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    push(fatal, { code: 'not_an_object', severity: 'fatal', message: 'File must contain a JSON object with schema_version, papers, and questions.' });
    return report;
  }

  const raw = rawInput as Record<string, unknown>;
  const version = typeof raw.schema_version === 'string' ? raw.schema_version.trim() : null;
  if (!version) {
    push(fatal, { code: 'missing_schema_version', severity: 'fatal', message: 'Bank has no schema_version field.' });
  } else {
    const major = version.split('.')[0];
    if (String(major) !== String(SUPPORTED_SCHEMA_MAJOR)) {
      push(fatal, { code: 'unsupported_schema_major', severity: 'fatal', message: `Unsupported schema version ${version}.` });
    } else if (!SUPPORTED_SCHEMA_VERSIONS.includes(version)) {
      push(warnings, { code: 'unknown_schema_minor', severity: 'warning', message: `Newer minor schema version ${version}.` });
    }
  }

  if (!Array.isArray(raw.papers)) push(fatal, { code: 'papers_not_array', severity: 'fatal', message: 'Missing "papers" array.' });
  if (!Array.isArray(raw.questions)) push(fatal, { code: 'questions_not_array', severity: 'fatal', message: 'Missing "questions" array.' });
  if (fatal.length) return report;

  const bankId = typeof raw.bank_id === 'string' && raw.bank_id ? raw.bank_id : null;
  const prov = raw.provenance && typeof raw.provenance === 'object' ? (raw.provenance as Record<string, unknown>) : null;
  const demoFlag = raw.is_demonstration === true || prov?.kind === 'synthetic_demo';

  const bankDefaults = {
    bankId,
    demoFlag,
    bankExamDefault: typeof raw.exam === 'string' ? raw.exam : null,
    bankKeySource: null,
    examTrack,
  };

  const paperById = new Map<string, BankPaper>();
  for (const rawPaper of raw.papers as unknown[]) {
    const { paper, issues } = normalisePaper(rawPaper, bankDefaults);
    for (const issue of issues) push(issue.severity === 'error' ? errors : issue.severity === 'warning' ? warnings : infos, issue);
    if (!paper) continue;
    if (paperById.has(paper.paper_id)) {
      report.duplicatePaperIds.push(paper.paper_id);
      continue;
    }
    paperById.set(paper.paper_id, paper);
  }

  const questions: BankQuestion[] = [];
  const seenIds = new Map<string, number>();
  const fingerprintMap = new Map<string, string[]>();
  const rawDuplicateIds: string[] = [];

  (raw.questions as unknown[]).forEach((rawQuestion, index) => {
    const paperRef = rawQuestion && typeof rawQuestion === 'object' ? String((rawQuestion as Record<string, unknown>).paper_id ?? '') : '';
    const { question, issues } = normaliseQuestion(rawQuestion, {
      ...bankDefaults,
      paperId: paperRef || null,
      paper: paperById.get(paperRef) || null,
    });
    const hasError = issues.some((i) => i.severity === 'error');
    for (const issue of issues) {
      push(issue.severity === 'error' ? errors : issue.severity === 'warning' ? warnings : infos, { ...issue, index });
    }
    if (!question || hasError) {
      const qid = question?.id ?? String((rawQuestion as Record<string, unknown> | null)?.id ?? `index-${index}`);
      report.rejected.push({ id: qid, index, reason: issues.filter((i) => i.severity === 'error').map((i) => i.message).join(' ') });
      return;
    }
    if (seenIds.has(question.id)) {
      rawDuplicateIds.push(question.id);
      report.rejected.push({ id: question.id, index, reason: 'Duplicate id within file.' });
      return;
    }
    seenIds.set(question.id, index);
    const list = fingerprintMap.get(question.fingerprint) || [];
    list.push(question.id);
    fingerprintMap.set(question.fingerprint, list);
    questions.push(question);
  });

  report.duplicateIds = uniq(rawDuplicateIds);

  // Near-duplicate check (shingle Jaccard with budget)
  const shingleIndex = new Map<string, string[]>();
  const qShingles = new Map<string, Set<string>>();
  const qTokens = new Map<string, Set<string>>();
  for (const q of questions) {
    const text = q.text_key || '';
    qTokens.set(q.id, tokenSet(text));
    const set = shingles(text, 3);
    qShingles.set(q.id, set);
    for (const s of Array.from(set).slice(0, 40)) {
      const bucket = shingleIndex.get(s) || [];
      if (bucket.length < 40) bucket.push(q.id);
      shingleIndex.set(s, bucket);
    }
  }
  const compared = new Set<string>();
  const nearDuplicates: ValidationReport['nearDuplicates'] = [];
  let budget = 200000;
  for (const bucket of shingleIndex.values()) {
    if (bucket.length < 2 || bucket.length > 40) continue;
    for (let i = 0; i < bucket.length && budget > 0; i += 1) {
      for (let j = i + 1; j < bucket.length && budget > 0; j += 1) {
        const [a, b] = [bucket[i], bucket[j]].sort();
        const key = `${a}|${b}`;
        if (compared.has(key)) continue;
        compared.add(key);
        budget -= 1;
        const sim = Math.max(jaccard(qTokens.get(a)!, qTokens.get(b)!), jaccard(qShingles.get(a)!, qShingles.get(b)!));
        if (sim >= nearThreshold) nearDuplicates.push({ a, b, similarity: Math.round(sim * 1000) / 1000, basis: 'similar wording' });
      }
    }
  }
  report.nearDuplicates = nearDuplicates.sort((x, y) => y.similarity - x.similarity);

  const byPaper = new Map<string, BankQuestion[]>();
  for (const q of questions) {
    if (!q.paper_id) q.paper_id = 'UNASSIGNED';
    const arr = byPaper.get(q.paper_id) || [];
    arr.push(q);
    byPaper.set(q.paper_id, arr);
  }

  for (const [paperId, qs] of byPaper.entries()) {
    if (!paperById.has(paperId)) {
      report.placeholderPapers.push(paperId);
      paperById.set(paperId, {
        paper_id: paperId,
        exam_track: examTrack,
        exam: qs[0]?.exam || bankDefaults.bankExamDefault || null,
        year: typeof qs[0]?.year === 'number' ? qs[0].year : null,
        paper_name: null,
        paper_code: null,
        set_code: qs[0]?.set_code ?? null,
        original_question_count: qs.length,
        duration_minutes: null,
        total_marks: null,
        scoring: { rules_known: false },
        question_order: [],
        placeholder: true,
        is_demonstration: demoFlag,
      });
    }
  }

  for (const [paperId, paper] of paperById.entries()) {
    const qs = byPaper.get(paperId) || [];
    const idsPresent = new Set(qs.map((q) => q.id));
    const ordered = paper.question_order.filter((id) => idsPresent.has(id));
    const missingFromOrder = qs.filter((q) => !ordered.includes(q.id));
    missingFromOrder.sort((a, b) => Number(a.question_number ?? 0) - Number(b.question_number ?? 0));
    ordered.push(...missingFromOrder.map((q) => q.id));
    paper.question_order = ordered.length ? ordered : qs.map((q) => q.id);
    paper.original_order_preserved = missingFromOrder.length === 0;
  }

  report.papers = Array.from(paperById.values());
  report.questions = questions;
  report.meta = {
    bankId,
    bankName: typeof raw.bank_name === 'string' ? raw.bank_name : null,
    schemaVersion: version,
    demoFlag,
    examTrack,
    generator: raw.generator || null,
    provenance: raw.provenance || null,
    generatedAt: raw.generated_at || null,
  };
  report.stats = {
    papers: report.papers.length,
    questions: questions.length,
    rejectedRecords: report.rejected.length,
    errors: errors.length,
    warnings: warnings.length,
    bilingual: questions.filter((q) => q.language_variants.en && q.language_variants.hi).length,
    missingAnswers: questions.filter((q) => !q.supplied.answer && !q.verified?.answer).length,
    disputedAnswers: questions.filter((q) => q.dispute?.is_disputed || q.supplied.status === 'disputed').length,
    withExplanation: questions.filter((q) => q.explanation).length,
  };
  report.ok = fatal.length === 0 && questions.length > 0;
  return report;
}
