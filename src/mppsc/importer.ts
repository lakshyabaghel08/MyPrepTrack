import type { BankPaper, BankQuestion, PracticeExamId, QuestionIndexMeta } from '../types';
import { uid } from '../lib/id';
import { BUILTIN_BANK_ID, BUILTIN_BANK_PATH, IDB_STORES, RETIRED_PAPER_IDS } from './constants';
import { idbGet, idbGetAll, idbGetAllKeys, idbGetMeta, idbPut, idbPutMany, idbRemove, idbSetMeta } from './idb';
import { answerIntegrity } from './schema';
import { sha256Hex } from './util';
import { validateBank, type ValidationReport } from './validate';

export interface BankAnalysis {
  stage: 'error' | 'blocked' | 'ready';
  filename: string | null;
  fileSha256: string | null;
  fatalMessage: string | null;
  report: ValidationReport | null;
  comparison?: {
    existingQuestionCount: number;
    newQuestions: number;
    alreadyPresent: number;
    identicalRecords: number;
    changedRecords: number;
    newPapers: number;
  };
}

export async function analyseBankText(
  text: string,
  opts: { filename?: string; examTrack?: PracticeExamId; nearDuplicateThreshold?: number } = {},
): Promise<BankAnalysis> {
  const fileSha256 = await sha256Hex(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return {
      stage: 'error',
      filename: opts.filename || null,
      fileSha256,
      fatalMessage: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      report: null,
    };
  }
  const report = validateBank(parsed, {
    examTrack: opts.examTrack ?? 'mppsc',
    nearDuplicateThreshold: opts.nearDuplicateThreshold ?? 0.62,
  });
  const [existingIds, existingPaperIds, existingQuestions] = await Promise.all([
    idbGetAllKeys(IDB_STORES.QUESTIONS).then((k) => new Set(k.map(String))),
    idbGetAllKeys(IDB_STORES.PAPERS).then((k) => new Set(k.map(String))),
    idbGetAll<BankQuestion>(IDB_STORES.QUESTIONS),
  ]);
  const fpSet = new Set(existingQuestions.map((q) => `${q.id}::${q.fingerprint}`));
  let alreadyPresent = 0;
  let identicalRecords = 0;
  for (const q of report.questions) {
    if (existingIds.has(q.id)) {
      alreadyPresent += 1;
      if (fpSet.has(`${q.id}::${q.fingerprint}`)) identicalRecords += 1;
    }
  }
  return {
    stage: report.fatal.length ? 'blocked' : 'ready',
    filename: opts.filename || null,
    fileSha256,
    fatalMessage: report.fatal.length ? report.fatal.map((f) => f.message).join(' ') : null,
    report,
    comparison: {
      existingQuestionCount: existingIds.size,
      newQuestions: report.questions.length - alreadyPresent,
      alreadyPresent,
      identicalRecords,
      changedRecords: alreadyPresent - identicalRecords,
      newPapers: report.papers.filter((p) => !existingPaperIds.has(p.paper_id)).length,
    },
  };
}

export async function executeBankImport(
  analysis: BankAnalysis,
  options: { conflictPolicy?: 'skip' | 'update' | 'keep_both' } = {},
) {
  if (!analysis.report || analysis.stage !== 'ready') {
    throw new Error(analysis.fatalMessage || 'Bank validation failed.');
  }
  const report = analysis.report;
  const conflictPolicy = options.conflictPolicy || 'skip';
  const existingPapers = new Map((await idbGetAll<BankPaper>(IDB_STORES.PAPERS)).map((p) => [p.paper_id, p]));
  const existingIds = new Set((await idbGetAllKeys(IDB_STORES.QUESTIONS)).map(String));

  const papersToWrite: BankPaper[] = [];
  let papersAdded = 0;
  let papersUpdated = 0;
  for (const p of report.papers) {
    const prior = existingPapers.get(p.paper_id);
    if (!prior) {
      papersToWrite.push(p);
      papersAdded += 1;
    } else {
      papersToWrite.push({
        ...prior,
        ...p,
        scoring: prior.user_scoring_override ? prior.scoring : p.scoring,
        user_scoring_override: prior.user_scoring_override || null,
        updated_at: new Date().toISOString(),
      });
      papersUpdated += 1;
    }
  }

  const questionsToWrite: BankQuestion[] = [];
  let questionsAdded = 0;
  let questionsUpdated = 0;
  let questionsSkipped = 0;
  let questionsKeptBoth = 0;

  for (const q of report.questions) {
    const prior = existingIds.has(q.id) ? await idbGet<BankQuestion>(IDB_STORES.QUESTIONS, q.id) : undefined;
    if (!prior) {
      questionsToWrite.push(q);
      questionsAdded += 1;
      continue;
    }
    if (prior.fingerprint === q.fingerprint && conflictPolicy !== 'update') {
      questionsSkipped += 1;
      continue;
    }
    if (conflictPolicy === 'skip') {
      questionsSkipped += 1;
      continue;
    }
    if (conflictPolicy === 'keep_both') {
      const newId = `${q.id}~imp-${Date.now().toString(36)}`;
      questionsToWrite.push({ ...q, id: newId, duplicate_of: q.id });
      questionsKeptBoth += 1;
      continue;
    }
    // Merge preserving user classification edits & verified overrides
    const userCls = Boolean(prior.classification?.userEditedAt);
    const userVerified = prior.verified?.source === 'user_correction';
    questionsToWrite.push({
      ...q,
      classification: userCls ? prior.classification : q.classification,
      verified: userVerified ? prior.verified : q.verified || prior.verified || null,
      dispute: prior.dispute?.raised_by === 'user' ? prior.dispute : q.dispute || prior.dispute || null,
      explanation: q.explanation || prior.explanation || null,
      user_corrections: prior.user_corrections || [],
      updated_at: new Date().toISOString(),
    });
    questionsUpdated += 1;
  }

  if (papersToWrite.length) await idbPutMany(IDB_STORES.PAPERS, papersToWrite);
  if (questionsToWrite.length) await idbPutMany(IDB_STORES.QUESTIONS, questionsToWrite);

  const importRecord = {
    id: uid('import'),
    exam_track: report.meta.examTrack,
    bank_id: report.meta.bankId,
    bank_name: report.meta.bankName,
    schema_version: report.meta.schemaVersion,
    filename: analysis.filename,
    file_sha256: analysis.fileSha256,
    imported_at: new Date().toISOString(),
    conflict_policy: conflictPolicy,
    counts: {
      papersAdded,
      papersUpdated,
      questionsAdded,
      questionsUpdated,
      questionsSkipped,
      questionsKeptBoth,
      rejectedRecords: report.rejected.length,
    },
  };
  await idbPut(IDB_STORES.IMPORTS, importRecord);
  await idbSetMeta('last_import', { at: importRecord.imported_at, bank_id: importRecord.bank_id, counts: importRecord.counts });
  return importRecord;
}

export async function ensureBuiltinMppscBank(): Promise<{ loaded: boolean; count: number; error?: string }> {
  try {
    // Retire 2009-2011 papers if ever present
    const existingPapers = await idbGetAll<BankPaper>(IDB_STORES.PAPERS);
    for (const p of existingPapers) {
      if (RETIRED_PAPER_IDS.has(p.paper_id)) {
        await idbRemove(IDB_STORES.PAPERS, p.paper_id);
      }
    }
    const existingQuestions = await idbGetAll<BankQuestion>(IDB_STORES.QUESTIONS);
    const mppscExisting = existingQuestions.filter((q) => (q.exam_track || 'mppsc') === 'mppsc');
    const meta = await idbGetMeta<{ sha256?: string; stored_questions?: number }>('builtin_bank');

    const res = await fetch(BUILTIN_BANK_PATH, { cache: 'no-cache' });
    if (!res.ok) {
      return { loaded: false, count: mppscExisting.length, error: `HTTP ${res.status} loading MPPSC bank` };
    }
    const text = await res.text();
    const sha = await sha256Hex(text);
    if (meta?.sha256 && sha && meta.sha256 === sha && mppscExisting.length > 0) {
      return { loaded: false, count: mppscExisting.length };
    }

    const analysis = await analyseBankText(text, { filename: 'mymppsc-pyq-bank.json', examTrack: 'mppsc' });
    if (analysis.stage !== 'ready') {
      return { loaded: false, count: mppscExisting.length, error: analysis.fatalMessage || 'Invalid built-in bank' };
    }
    const conflictPolicy = mppscExisting.length > 0 ? 'update' : 'skip';
    const rec = await executeBankImport(analysis, { conflictPolicy });
    await idbSetMeta('builtin_bank', {
      bank_id: BUILTIN_BANK_ID,
      sha256: sha,
      stored_questions: (await idbGetAll<BankQuestion>(IDB_STORES.QUESTIONS)).filter((q) => (q.exam_track || 'mppsc') === 'mppsc').length,
      loaded_at: new Date().toISOString(),
      counts: rec.counts,
    });
    return { loaded: true, count: rec.counts.questionsAdded + rec.counts.questionsUpdated };
  } catch (err) {
    return { loaded: false, count: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export function buildQuestionMeta(q: BankQuestion): QuestionIndexMeta {
  const integrity = answerIntegrity(q);
  const preferred = q.language_variants?.en || q.language_variants?.hi || Object.values(q.language_variants || {})[0];
  const stem = preferred?.question_text?.replace(/\s+/g, ' ').trim() || '';
  return {
    id: q.id,
    exam_track: q.exam_track || 'mppsc',
    paper_id: q.paper_id || null,
    year: q.year ?? null,
    question_number: q.question_number ?? null,
    question_type: q.question_type || 'single_correct',
    subject: q.classification?.subject || 'Unclassified',
    topic: q.classification?.topic || null,
    subtopic: q.classification?.subtopic || null,
    unclassified: Boolean(q.classification?.isUnclassified || (!q.classification?.subject && !q.classification?.topic)),
    langs: (['en', 'hi'] as const).filter((l) => Boolean(q.language_variants?.[l])),
    hasExplanation: Boolean(q.explanation && (q.explanation.correct_reasoning || q.explanation.option_explanations?.length)),
    hasSuppliedAnswer: Boolean(q.supplied?.answer?.length),
    hasVerifiedAnswer: Boolean(q.verified?.answer?.length),
    disputed: integrity.disputed,
    needsAttention: integrity.needsAttention,
    demonstration: Boolean(q.is_demonstration),
    cancelled: Boolean(q.is_cancelled || q.metadata?.is_cancelled || q.metadata?.cancelled),
    revision_excluded: Boolean(q.revision_excluded),
    fingerprint: q.fingerprint,
    text_key: q.text_key,
    stemPreview: stem.slice(0, 140),
  };
}

export async function exportBankJson(examTrack?: PracticeExamId) {
  const [papers, questions] = await Promise.all([
    idbGetAll<BankPaper>(IDB_STORES.PAPERS),
    idbGetAll<BankQuestion>(IDB_STORES.QUESTIONS),
  ]);
  const filteredPapers = examTrack ? papers.filter((p) => (p.exam_track || 'mppsc') === examTrack) : papers;
  const filteredQs = examTrack ? questions.filter((q) => (q.exam_track || 'mppsc') === examTrack) : questions;
  return {
    schema_version: '1.0.0',
    bank_id: `mypreptrack-${examTrack || 'all'}-export`,
    bank_name: `PrePTracK ${(examTrack || 'all').toUpperCase()} Question Bank Export`,
    exported_at: new Date().toISOString(),
    papers: filteredPapers,
    questions: filteredQs,
  };
}
