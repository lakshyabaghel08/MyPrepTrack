import type { BankPaper, BankQuestion, PracticeExamId, QuestionLanguageVariant, QuestionType } from '../types';
import { ANSWER_KEY_STATUSES, QUESTION_TYPES, VALIDATION_STATUSES } from './constants';
import { normaliseText } from './util';

export const OPTION_KEY_RE = /^[A-Za-z0-9]{1,3}$/;
export const MIN_OPTIONS = 2;

const SUPPORTED_LANGUAGES = ['en', 'hi'] as const;
const asString = (v: unknown): string | null =>
  typeof v === 'string' ? v.trim() : v === null || v === undefined ? null : String(v);
const asNumber = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const asBool = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null);

function normaliseStatus(value: unknown, allowed: Record<string, unknown>, fallback: string): string {
  const v = asString(value);
  if (v && Object.prototype.hasOwnProperty.call(allowed, v)) return v;
  return fallback;
}

export function normaliseVariant(raw: unknown): QuestionLanguageVariant | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const text = typeof obj.question_text === 'string' ? obj.question_text.trim() : '';
  if (!text) return null;
  const options = asArray(obj.options)
    .map((opt, i) => {
      if (!opt || typeof opt !== 'object') return null;
      const o = opt as Record<string, unknown>;
      const key = asString(o.key) ?? String.fromCharCode(65 + i);
      const optText = typeof o.text === 'string' ? o.text : o.text === null || o.text === undefined ? '' : String(o.text);
      return { key, text: optText };
    })
    .filter((x): x is { key: string; text: string } => Boolean(x));
  return {
    question_text: String(obj.question_text),
    instructions: asString(obj.instructions) || null,
    options,
  };
}

export function normaliseLanguageVariants(raw: unknown): { en?: QuestionLanguageVariant; hi?: QuestionLanguageVariant } {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const variants: { en?: QuestionLanguageVariant; hi?: QuestionLanguageVariant } = {};
  for (const lang of SUPPORTED_LANGUAGES) {
    const variant = normaliseVariant(source[lang]);
    if (variant) variants[lang] = variant;
  }
  return variants;
}

export function questionFingerprint(question: Pick<BankQuestion, 'id' | 'language_variants'>): string {
  const preferred = question.language_variants?.en || Object.values(question.language_variants || {})[0];
  if (!preferred) return `id:${question.id}`;
  const text = normaliseText(preferred.question_text);
  const opts = (preferred.options || []).map((o) => normaliseText(o.text)).sort().join('~');
  return `${text}||${opts}`;
}

export function questionTextKey(question: Pick<BankQuestion, 'language_variants'>): string {
  const preferred = question.language_variants?.en || Object.values(question.language_variants || {})[0];
  return preferred ? normaliseText(preferred.question_text) : '';
}

export interface ValidationIssue {
  code: string;
  severity: 'fatal' | 'error' | 'warning' | 'info';
  message: string;
  questionId?: string;
  paperId?: string;
  index?: number;
  ids?: string[];
  fingerprint?: string;
  pairs?: unknown[];
}

export function normaliseQuestion(
  rawInput: unknown,
  ctx: {
    bankId?: string | null;
    demoFlag?: boolean;
    bankExamDefault?: string | null;
    bankKeySource?: string | null;
    paperId?: string | null;
    paper?: BankPaper | null;
    examTrack?: PracticeExamId;
  } = {},
): { question: BankQuestion | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!rawInput || typeof rawInput !== 'object') {
    return { question: null, issues: [{ code: 'record_not_object', severity: 'error', message: 'Record is not a JSON object.' }] };
  }
  const raw = rawInput as Record<string, unknown>;
  const id = asString(raw.id);
  if (!id) {
    return { question: null, issues: [{ code: 'missing_id', severity: 'error', message: 'Record has no id; cannot be imported.' }] };
  }
  const at = (code: string, severity: ValidationIssue['severity'], message: string) =>
    issues.push({ code, severity, message, questionId: id });

  const variants = normaliseLanguageVariants(raw.language_variants);
  const variantLangs = Object.keys(variants) as Array<'en' | 'hi'>;
  if (!variantLangs.length) {
    at('missing_language_variant', 'error', 'No usable language variant found.');
  }
  for (const lang of variantLangs) {
    const v = variants[lang]!;
    if (!v.options.length) at('missing_options', 'error', `[${lang}] Question has no options.`);
    else if (v.options.length < MIN_OPTIONS) at('too_few_options', 'error', `[${lang}] Question has only ${v.options.length} option(s).`);
    const seenKeys = new Set<string>();
    for (const opt of v.options) {
      if (!OPTION_KEY_RE.test(opt.key || '')) at('bad_option_key', 'error', `[${lang}] Option key "${opt.key}" is invalid.`);
      if (seenKeys.has(opt.key)) at('duplicate_option_key', 'error', `[${lang}] Duplicate option key "${opt.key}".`);
      seenKeys.add(opt.key);
      if (!opt.text || !String(opt.text).trim()) at('empty_option_text', 'warning', `[${lang}] Option "${opt.key}" has empty text.`);
    }
  }

  const qtype = asString(raw.question_type);
  const questionType: QuestionType = (qtype && QUESTION_TYPES[qtype] ? qtype : qtype ? 'other' : 'single_correct') as QuestionType;
  if (qtype && !QUESTION_TYPES[qtype]) at('unknown_question_type', 'warning', `Unknown question type "${qtype}"; stored as "other".`);

  const suppliedRaw = (raw.supplied_answer && typeof raw.supplied_answer === 'object' ? raw.supplied_answer : raw.supplied && typeof raw.supplied === 'object' ? raw.supplied : {}) as Record<string, unknown>;
  const suppliedAnswerRaw = Array.isArray(suppliedRaw.answer)
    ? suppliedRaw.answer
    : suppliedRaw.answer == null
      ? null
      : [suppliedRaw.answer];
  const suppliedAnswer = suppliedAnswerRaw
    ? suppliedAnswerRaw.map((a) => asString(a)).filter((a): a is string => Boolean(a))
    : null;

  let keyStatus = normaliseStatus(raw.answer_key_status ?? suppliedRaw.status, ANSWER_KEY_STATUSES, '');
  if (!keyStatus) keyStatus = suppliedAnswer && suppliedAnswer.length ? 'unknown' : 'missing';
  if (!suppliedAnswer || !suppliedAnswer.length) {
    keyStatus = normaliseStatus(keyStatus, ANSWER_KEY_STATUSES, 'missing');
    at('missing_answer_key', 'warning', 'Supplied answer key entry is missing.');
  }

  if (suppliedAnswer) {
    const allKeys = new Set<string>();
    for (const v of Object.values(variants)) for (const o of v.options) allKeys.add(o.key);
    for (const a of suppliedAnswer) {
      if (allKeys.size && !allKeys.has(a)) {
        at('invalid_answer_reference', 'error', `Supplied answer "${a}" does not match any option key.`);
      }
    }
  }

  const verifiedRaw = (raw.verified_answer && typeof raw.verified_answer === 'object' ? raw.verified_answer : raw.verified && typeof raw.verified === 'object' ? raw.verified : null) as Record<string, unknown> | null;
  const verifiedAnswerArr = verifiedRaw
    ? (Array.isArray(verifiedRaw.answer)
        ? verifiedRaw.answer.map(asString).filter((x): x is string => Boolean(x))
        : verifiedRaw.answer == null
          ? []
          : [asString(verifiedRaw.answer)].filter((x): x is string => Boolean(x)))
    : null;

  const disputeRaw = (raw.dispute && typeof raw.dispute === 'object' ? raw.dispute : null) as Record<string, unknown> | null;
  const verified = verifiedRaw
    ? {
        answer: verifiedAnswerArr && verifiedAnswerArr.length ? verifiedAnswerArr : null,
        status: normaliseStatus(verifiedRaw.status, { verified: 1, partially_verified: 1, unresolved: 1 }, 'unresolved'),
        verified_by: asString(verifiedRaw.verified_by),
        verified_at: asString(verifiedRaw.verified_at),
        source: asString(verifiedRaw.source) ?? undefined,
        evidence: asArray(verifiedRaw.evidence),
        original: {
          answer: verifiedAnswerArr && verifiedAnswerArr.length ? verifiedAnswerArr : null,
          verified_by: asString(verifiedRaw.verified_by),
          verified_at: asString(verifiedRaw.verified_at),
        },
        history: [],
      }
    : null;

  const explanationRaw = (raw.explanation && typeof raw.explanation === 'object' ? raw.explanation : null) as Record<string, unknown> | null;
  let explanation = null;
  if (explanationRaw) {
    const correct = asString(explanationRaw.correct_reasoning ?? explanationRaw.text);
    const optionExplanations = asArray(explanationRaw.option_explanations)
      .map((oe) => {
        if (!oe || typeof oe !== 'object') return null;
        const o = oe as Record<string, unknown>;
        return { key: asString(o.key), text: asString(o.text), is_correct: asBool(o.is_correct), reason: asString(o.reason) };
      })
      .filter((oe): oe is NonNullable<typeof oe> => Boolean(oe && (oe.text || oe.key)));
    if (correct || optionExplanations.length > 0) {
      explanation = {
        language: 'en',
        correct_reasoning: correct,
        option_explanations: optionExplanations,
        key_concepts: asArray(explanationRaw.key_concepts).map(asString).filter((x): x is string => Boolean(x)),
        revision_takeaways: asArray(explanationRaw.revision_takeaways).map(asString).filter((x): x is string => Boolean(x)),
        sources: asArray(explanationRaw.sources)
          .map((s) => (typeof s === 'string' ? { title: s } : s && typeof s === 'object' ? (s as Record<string, string>) : null))
          .filter((x): x is Record<string, string> => Boolean(x)),
      };
    }
  }

  const cls = (raw.classification && typeof raw.classification === 'object' ? raw.classification : null) as Record<string, unknown> | null;
  const subject = asString(raw.subject ?? cls?.subject);
  const topic = asString(raw.topic ?? cls?.topic);
  const subtopic = asString(raw.subtopic ?? cls?.subtopic);
  if (!subject && !topic) at('unclassified', 'warning', 'Question has no subject/topic classification.');

  const validationStatus = normaliseStatus(
    raw.validation_status,
    VALIDATION_STATUSES,
    issues.some((i) => i.severity === 'error')
      ? 'invalid'
      : issues.some((i) => i.severity === 'warning')
        ? 'valid_with_warnings'
        : 'valid',
  );

  const metaObj = raw.metadata && typeof raw.metadata === 'object' ? (raw.metadata as Record<string, unknown>) : {};
  const question: BankQuestion = {
    id,
    exam_track: ctx.examTrack || (raw.exam_track === 'upsc' ? 'upsc' : 'mppsc'),
    exam: asString(raw.exam) || ctx.bankExamDefault || null,
    year: asNumber(raw.year) ?? asString(raw.year),
    paper_id: asString(raw.paper_id) || ctx.paperId || null,
    set_code: asString(raw.set_code),
    question_number: asNumber(raw.question_number) ?? asString(raw.question_number),
    question_type: questionType,
    language_variants: variants,
    classification: {
      subject,
      topic,
      subtopic,
      isUnclassified: !subject && !topic,
      original: { subject, topic, subtopic },
      history: [],
    },
    supplied: {
      answer: suppliedAnswer && suppliedAnswer.length ? suppliedAnswer : null,
      status: keyStatus,
      source: asString(suppliedRaw.source) ?? ctx.bankKeySource ?? null,
      notes: asString(suppliedRaw.notes),
      imported_at: new Date().toISOString(),
    },
    verified,
    verification_evidence: asArray(raw.verification_evidence),
    dispute: disputeRaw
      ? {
          is_disputed: disputeRaw.is_disputed === true || Boolean(disputeRaw.reason && raw.answer_key_status === 'disputed'),
          status: normaliseStatus(disputeRaw.status, { open: 1, resolved: 1, unresolved: 1 }, '') || null,
          reason: asString(disputeRaw.reason),
          raised_by: asString(disputeRaw.raised_by),
        }
      : null,
    explanation,
    source_reference: raw.source_reference && typeof raw.source_reference === 'object' ? (raw.source_reference as Record<string, unknown>) : null,
    validation_status: validationStatus,
    is_demonstration: raw.is_demonstration === true || ctx.demoFlag === true,
    is_cancelled: Boolean(raw.is_cancelled || metaObj.is_cancelled || metaObj.cancelled),
    metadata: metaObj,
    fingerprint: '',
    text_key: '',
    updated_at: new Date().toISOString(),
  };

  question.fingerprint = questionFingerprint(question);
  question.text_key = questionTextKey(question);
  return { question, issues };
}

export function normalisePaper(
  rawInput: unknown,
  ctx: { bankId?: string | null; demoFlag?: boolean; bankExamDefault?: string | null; examTrack?: PracticeExamId } = {},
): { paper: BankPaper | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!rawInput || typeof rawInput !== 'object') {
    return { paper: null, issues: [{ code: 'paper_not_object', severity: 'error', message: 'Paper record is not a JSON object.' }] };
  }
  const raw = rawInput as Record<string, unknown>;
  const paperId = asString(raw.paper_id);
  if (!paperId) {
    return { paper: null, issues: [{ code: 'paper_missing_id', severity: 'error', message: 'Paper record has no paper_id.' }] };
  }
  const scoringRaw = (raw.scoring && typeof raw.scoring === 'object' ? raw.scoring : {}) as Record<string, unknown>;
  let rulesKnown = scoringRaw.rules_known === true;
  const marksPerCorrect = asNumber(scoringRaw.marks_per_correct);
  const negative = asNumber(scoringRaw.negative_marks_per_incorrect);
  if (rulesKnown && marksPerCorrect === null) rulesKnown = false;

  const paper: BankPaper = {
    paper_id: paperId,
    exam_track: ctx.examTrack || (raw.exam_track === 'upsc' ? 'upsc' : 'mppsc'),
    exam: asString(raw.exam) || ctx.bankExamDefault || null,
    year: asNumber(raw.year),
    paper_name: asString(raw.paper_name),
    paper_code: asString(raw.paper_code),
    set_code: asString(raw.set_code),
    original_question_count: asNumber(raw.original_question_count),
    duration_minutes: asNumber(raw.duration_minutes),
    total_marks: asNumber(raw.total_marks),
    scoring: {
      rules_known: rulesKnown,
      marks_per_correct: marksPerCorrect ?? undefined,
      negative_marks_per_incorrect: negative ?? undefined,
      negative_marking_enabled: asBool(scoringRaw.negative_marking_enabled) ?? (negative ? true : undefined),
      marks_for_unanswered: asNumber(scoringRaw.marks_for_unanswered) ?? undefined,
      rules_source: asString(scoringRaw.rules_source),
      notes: asString(scoringRaw.notes),
      scheme_id: asString(scoringRaw.scheme_id),
    },
    question_order: asArray(raw.question_order).map(asString).filter((x): x is string => Boolean(x)),
    answer_key: raw.answer_key && typeof raw.answer_key === 'object' ? (raw.answer_key as Record<string, unknown>) : null,
    source_files: asArray(raw.source_files),
    import_validation: raw.import_validation && typeof raw.import_validation === 'object' ? (raw.import_validation as Record<string, unknown>) : null,
    is_demonstration: raw.is_demonstration === true || ctx.demoFlag === true,
    user_scoring_override: raw.user_scoring_override && typeof raw.user_scoring_override === 'object' ? (raw.user_scoring_override as Record<string, unknown>) : null,
    imported_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  return { paper, issues };
}

export function displayVariant(question: BankQuestion, language: 'en' | 'hi' = 'en') {
  const variants = question?.language_variants || {};
  if (variants[language]) return { lang: language, variant: variants[language]!, fallback: false };
  const fallbackLang = Object.keys(variants)[0] as 'en' | 'hi' | undefined;
  if (!fallbackLang) return { lang: null, variant: null, fallback: true };
  return { lang: fallbackLang, variant: variants[fallbackLang]!, fallback: true };
}

export function availableLanguages(question: BankQuestion): Array<'en' | 'hi'> {
  return SUPPORTED_LANGUAGES.filter((l) => Boolean(question?.language_variants?.[l]));
}

export function isBilingual(question: BankQuestion): boolean {
  return availableLanguages(question).length > 1;
}

export function effectiveAnswer(
  question: BankQuestion,
  policy: 'verified_preferred' | 'supplied' | 'verified_only' = 'verified_preferred',
): { answer: string[] | null; basis: 'verified' | 'supplied' | null } {
  const supplied = question?.supplied?.answer && question.supplied.answer.length ? question.supplied.answer : null;
  const verified = question?.verified?.answer && question.verified.answer.length ? question.verified.answer : null;
  if (policy === 'supplied') return { answer: supplied, basis: supplied ? 'supplied' : null };
  if (policy === 'verified_only') return { answer: verified, basis: verified ? 'verified' : null };
  if (verified) return { answer: verified, basis: 'verified' };
  return { answer: supplied, basis: supplied ? 'supplied' : null };
}

export function answerIntegrity(question: BankQuestion) {
  const supplied = question?.supplied?.answer || null;
  const verified = question?.verified?.answer || null;
  const disputed = Boolean(question?.dispute?.is_disputed) || question?.supplied?.status === 'disputed';
  const missing = !supplied && !verified;
  const conflict = Boolean(supplied && verified && supplied.slice().sort().join(',') !== verified.slice().sort().join(','));
  const unresolved = Boolean(missing || disputed || question?.dispute?.status === 'open');
  return {
    supplied,
    verified,
    disputed,
    missing,
    conflict,
    unresolved,
    needsAttention: Boolean(missing || disputed || conflict),
    label: missing
      ? 'Answer key missing'
      : disputed
        ? 'Answer key disputed'
        : conflict
          ? 'Verified answer differs from supplied key'
          : null,
  };
}
