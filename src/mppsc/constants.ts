import type { PracticeSettings } from '../types';

export const SUPPORTED_SCHEMA_MAJOR = 1;
export const SUPPORTED_SCHEMA_VERSIONS = ['1.0.0'];

export const IDB_NAME = 'mypreptrack';
export const IDB_VERSION = 1;

export const IDB_STORES = {
  QUESTIONS: 'questions',
  PAPERS: 'papers',
  TESTS: 'tests',
  ATTEMPTS: 'attempts',
  MISTAKES: 'mistakes',
  REVISION: 'revision',
  MPPSC_SYLLABUS_PROGRESS: 'mppsc_syllabus_progress',
  IMPORTS: 'imports',
  META: 'meta',
} as const;

export const QUESTION_TYPES: Record<string, string> = {
  single_correct: 'Single correct',
  multiple_correct: 'Multiple correct',
  statement_based: 'Statement based',
  matching: 'Matching',
  assertion_reason: 'Assertion–reason',
  other: 'Other',
};

export const NON_SHUFFLEABLE_TYPES = new Set(['matching']);

export const ANSWER_KEY_STATUSES: Record<string, string> = {
  supplied: 'Supplied',
  provisional: 'Provisional',
  final: 'Final',
  unofficial: 'Unofficial',
  disputed: 'Disputed',
  missing: 'Missing',
  unknown: 'Unknown',
};

export const VALIDATION_STATUSES: Record<string, string> = {
  valid: 'Valid',
  valid_with_warnings: 'Valid with warnings',
  invalid: 'Invalid',
  unknown: 'Unknown',
};

export const MISTAKE_TYPES: Record<string, string> = {
  incorrect: 'Incorrect',
  skipped: 'Skipped',
  flagged: 'Flagged for review',
  low_confidence_correct: 'Correct but uncertain',
  repeated: 'Repeated mistake',
};

export const CONFIDENCE_LEVELS: Record<string, string> = {
  confident: 'Confident',
  unsure: 'Unsure',
  guessed: 'Guessed',
};

export const FIXED_TEST_RULES = Object.freeze({
  confidence: 'optional' as const,
  answerPolicy: 'verified_preferred' as const,
  unresolvedPolicy: 'supplied' as const,
});

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  language: 'en',
  feedbackMode: 'exam',
  defaultScoring: {
    marksPerCorrect: 3,
    negativeMarksPerIncorrect: 1,
    negativeMarkingEnabled: true,
    marksForUnanswered: 0,
  },
  showTimer: true,
  autoSubmitOnExpiry: true,
  allowPause: true,
  randomizeOptions: false,
  revision: {
    intervals: { 1: 1, 2: 3, 3: 6, 4: 12, 5: 20, 6: 30 },
    hardResetTo: 1,
    minIntervalDays: 1,
    maxIntervalDays: 35,
    uncertainMultiplier: 0.6,
    guessMultiplier: 0.5,
    slowAnswerSeconds: 120,
    unansweredIsMiss: true,
    scope: 'weak_only',
    examDate: '2027-02-07',
    dailyCap: 30,
  },
  repeatPolicy: {
    preferUnseen: true,
    cooldownDays: 3,
    unseenRatio: 0.7,
    nearDuplicateThreshold: 0.62,
  },
};

export const UPSC_DEFAULT_SCORING = {
  marksPerCorrect: 2,
  negativeMarksPerIncorrect: 0.66,
  negativeMarkingEnabled: true,
  marksForUnanswered: 0,
};

export const SUBJECT_ORDER = [
  'History',
  'Polity',
  'Geography',
  'Environment',
  'Economy',
  'Science and Technology',
  'Art and Culture',
  'Madhya Pradesh Special',
  'Current Affairs',
  'General Aptitude',
  'Unclassified',
];

export const REVISION_SESSION_CAP = 40;
export const REVISION_HISTORY_CAP = 50;
export const BUILTIN_BANK_ID = 'mppsc-prelims-paper1-2019-2024';
export const BUILTIN_BANK_PATH = './data/pyq/mymppsc-pyq-bank.json';
export const RETIRED_PAPER_IDS = new Set([
  'mppsc-2009-gs1',
  'mppsc-2010-gs1',
  'mppsc-2011-gs1',
  'mppsc-prelims-2009-gs1',
  'mppsc-prelims-2010-gs1',
  'mppsc-prelims-2011-gs1',
]);
