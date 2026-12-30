/** Unified domain types for MyPrepTrack (PrePTracK). */

// ---------- App Track & Navigation ----------
export type ExamTrack = 'upsc' | 'mppsc' | 'combined';
export type PracticeExamId = 'mppsc' | 'upsc';
export type DensityMode = 'comfortable' | 'compact';
export type ThemeMode = 'dark' | 'light';

// ---------- UPSC Syllabus hierarchy ----------
export interface Paper {
  id: string;
  title: string;
  code: string | null;
  description: string;
  category: 'prelims' | 'mains' | 'optional';
  isOptional: boolean;
  weightage: number;
  order: number;
}
export interface Subject {
  id: string;
  paperId: string;
  title: string;
  description: string;
  weightage: number;
  order: number;
}
export interface Chapter {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  weightage: number;
  order: number;
}
export interface Topic {
  id: string;
  chapterId: string;
  title: string;
  description: string;
  weightage: number;
  order: number;
}
export interface Subtopic {
  id: string;
  topicId: string;
  title: string;
  description: string;
  weightage: number;
  order: number;
}

export type ItemType = 'paper' | 'subject' | 'chapter' | 'topic' | 'subtopic';
export type ItemStatus = 'not_started' | 'in_progress' | 'completed';
export type Confidence = 1 | 2 | 3;

export interface ItemProgress {
  itemId: string;
  itemType: ItemType;
  status: ItemStatus;
  revisionCount: number;
  confidence: Confidence | 0;
  lastRevisedAt: string | null;
  nextRevisionAt: string | null;
  notes: string;
  tags: string[];
  updatedAt: string;
}

// ---------- Tasks ----------
export type TaskStatus = 'upcoming' | 'in_progress' | 'completed';
export type Priority = 'low' | 'normal' | 'high' | 'critical';
export type PriorityBucket =
  | 'prelims_critical'
  | 'prelims_mains'
  | 'mains_heavy'
  | 'csat'
  | 'optional'
  | 'current_affairs'
  | 'general'
  | null;

export interface Task {
  id: string;
  name: string;
  subjectMapping: string;
  syllabusContext: string | null;
  studyStage: 'R0' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5';
  source: string | null;
  priority: Priority;
  priorityBucket: PriorityBucket;
  deadline: string;
  completedAt: string | null;
  status: TaskStatus;
  startTime: string | null;
  endTime: string | null;
  estimateMin: number | null;
  linkedTopicId: string | null;
  linkedSubtopicId: string | null;
  notes: string;
  createdAt: string;
  isEvent?: boolean;
}

// ---------- UPSC Revision Logs ----------
export interface RevisionLog {
  id: string;
  itemId: string;
  itemType: ItemType;
  revisionNumber: number;
  confidence: Confidence;
  revisedAt: string;
  notes: string;
}

// ---------- Legacy UPSC PYQ & Manual Tests ----------
export interface PYQ {
  id: string;
  exam: string;
  year: number;
  paper: string;
  question: string;
  result: 'not_attempted' | 'attempted' | 'mastered';
  topicId: string | null;
  notes: string;
  attemptedAt: string | null;
  createdAt: string;
}

export interface PrelimsTest {
  id: string;
  testName: string;
  testDate: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  score: number;
  maxScore: number;
  timeTakenMinutes: number | null;
  testType: 'Full Mock' | 'Sectional' | 'PYQ' | 'CSAT' | 'Mini';
  notes: string;
  createdAt: string;
}

export interface MainsTest {
  id: string;
  testName: string;
  testDate: string;
  paper: string;
  questionNumber: string | null;
  marksObtained: number;
  maxMarks: number;
  timeTakenMinutes: number | null;
  wordCount: number | null;
  testType: 'Full Mock' | 'Sectional' | 'Practice' | 'Essay';
  notes: string;
  createdAt: string;
}

// ---------- Focus Sessions & Forest Sanctuary ----------
export interface FocusSession {
  id: string;
  startedAt: string;
  durationMinutes: number;
  taskName: string;
  sessionType: 'focus' | 'break';
  completed: boolean;
}

export interface ForestStats {
  livingTrees: number;
  totalFocusMinutes: number;
  todayFocusMinutes: number;
  bestDayMinutes: number;
  streakDays: number;
  lastFocusDate: string;
  updatedAt?: string;
}

export interface Habit {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  archived?: boolean;
}
export interface HabitCompletion {
  id: string;
  habitId: string;
  date: string;
}

// ---------- Geography Optional Lectures ----------
export interface Lecture {
  id: string;
  title: string;
  subject: string;
  chapter: string;
  lectureNo: number;
  totalLectures: number;
  rangeStart: number;
  rangeEnd: number;
  completedLectures: number[];
  source: string;
  pdfFollowed: string;
  shortNotesMade: boolean;
  notesLink: string;
  revised: boolean;
  revisionCount: number;
  pyqsAttempted: number;
  status: 'not_started' | 'in_progress' | 'completed';
  lastWatchedAt: string | null;
  completedAt: string | null;
  notes: string;
  createdAt: string;
}

// ---------- Current Affairs & Answer Writing ----------
export interface CurrentAffairItem {
  id: string;
  date: string;
  source: string;
  category:
    | 'Polity'
    | 'Economy'
    | 'Environment'
    | 'S&T'
    | 'IR'
    | 'Geography'
    | 'Society'
    | 'Security'
    | 'Art & Culture'
    | 'Other';
  title: string;
  summary: string;
  relevance: 'prelims' | 'mains' | 'both' | 'none';
  revised: boolean;
  revisionCount: number;
  topicId: string | null;
  notes: string;
  createdAt: string;
}

export interface AnswerEntry {
  id: string;
  date: string;
  question: string;
  paper: string;
  wordCount: number | null;
  marksObtained: number | null;
  maxMarks: number | null;
  timeTakenMinutes: number | null;
  strengths: string[];
  improvements: string[];
  notes: string;
  createdAt: string;
}

// ---------- Practice Engine (MPPSC & Separate UPSC Bank) ----------
export type QuestionType =
  | 'single_correct'
  | 'multiple_correct'
  | 'statement_based'
  | 'matching'
  | 'assertion_reason'
  | 'other';

export interface QuestionOption {
  key: string;
  text: string;
}

export interface QuestionLanguageVariant {
  question_text: string;
  instructions?: string | null;
  options: QuestionOption[];
}

export interface QuestionExplanation {
  language?: string;
  correct_reasoning: string | null;
  option_explanations: Array<{
    key: string | null;
    text: string | null;
    is_correct: boolean | null;
    reason: string | null;
  }>;
  key_concepts: string[];
  revision_takeaways: string[];
  sources: Array<{ title?: string; url?: string; note?: string; label?: string }>;
}

export interface BankQuestion {
  id: string;
  exam_track?: PracticeExamId;
  exam: string | null;
  year: number | string | null;
  paper_id: string | null;
  set_code: string | null;
  question_number: number | string | null;
  question_type: QuestionType;
  language_variants: { en?: QuestionLanguageVariant; hi?: QuestionLanguageVariant };
  classification: {
    subject: string | null;
    topic: string | null;
    subtopic: string | null;
    isUnclassified: boolean;
    original: { subject: string | null; topic: string | null; subtopic: string | null };
    history: Array<Record<string, unknown>>;
    userEditedAt?: string;
    pipeline_latest?: Record<string, unknown>;
  };
  supplied: {
    answer: string[] | null;
    status: string;
    source: string | null;
    notes: string | null;
    imported_at: string;
  };
  verified: {
    answer: string[] | null;
    status: string;
    verified_by: string | null;
    verified_at: string | null;
    source?: string;
    evidence?: unknown[];
    original?: unknown;
    history?: Array<Record<string, unknown>>;
  } | null;
  verification_evidence?: unknown[];
  dispute: {
    is_disputed: boolean;
    status: string | null;
    reason: string | null;
    raised_by: string | null;
  } | null;
  explanation: QuestionExplanation | null;
  source_reference?: Record<string, unknown> | null;
  validation_status?: string;
  is_demonstration?: boolean;
  is_cancelled?: boolean;
  revision_excluded?: boolean;
  metadata?: Record<string, unknown>;
  fingerprint: string;
  text_key: string;
  user_corrections?: Array<Record<string, unknown>>;
  import_history?: Array<Record<string, unknown>>;
  duplicate_of?: string;
  updated_at?: string;
}

export interface QuestionIndexMeta {
  id: string;
  exam_track: PracticeExamId;
  paper_id: string | null;
  year: number | string | null;
  question_number: number | string | null;
  question_type: QuestionType;
  subject: string;
  topic: string | null;
  subtopic: string | null;
  unclassified: boolean;
  langs: string[];
  hasExplanation: boolean;
  hasSuppliedAnswer: boolean;
  hasVerifiedAnswer: boolean;
  disputed: boolean;
  needsAttention: boolean;
  demonstration: boolean;
  cancelled: boolean;
  revision_excluded?: boolean;
  fingerprint: string;
  text_key: string;
  stemPreview: string;
}

export interface PaperScoringRules {
  rules_known?: boolean;
  marks_per_correct?: number;
  negative_marks_per_incorrect?: number;
  negative_marking_enabled?: boolean;
  marks_for_unanswered?: number;
  rules_source?: string | null;
  notes?: string | null;
  scheme_id?: string | null;
}

export interface BankPaper {
  paper_id: string;
  exam_track?: PracticeExamId;
  exam: string | null;
  year: number | null;
  paper_name: string | null;
  paper_code: string | null;
  set_code: string | null;
  original_question_count: number | null;
  duration_minutes: number | null;
  total_marks: number | null;
  scoring: PaperScoringRules;
  question_order: string[];
  answer_key?: Record<string, unknown> | null;
  source_files?: unknown[];
  import_validation?: Record<string, unknown> | null;
  is_demonstration?: boolean;
  placeholder?: boolean;
  original_order_preserved?: boolean;
  user_scoring_override?: Record<string, unknown> | null;
  imported_at?: string;
  updated_at?: string;
  import_history?: Array<Record<string, unknown>>;
}

export type TestKind = 'pyq_full' | 'topic' | 'custom' | 'smart' | 'mistake_retry' | 'revision';
export type TestStatus = 'in_progress' | 'paused' | 'submitted' | 'abandoned';
export type AttemptOutcome = 'correct' | 'incorrect' | 'unanswered' | 'unscored';
export type PracticeConfidence = 'confident' | 'unsure' | 'guessed';

export interface QuestionResponse {
  selected: string[];
  flagged: boolean;
  confidence: PracticeConfidence | null;
  time_spent_ms: number;
  revealed: boolean;
  answered_at: string | null;
  visits: number;
  exclude_from_revision?: boolean;
}

export interface PracticeTest {
  id: string;
  exam_track: PracticeExamId;
  kind: TestKind;
  label: string;
  paper_id: string | null;
  paper_snapshot: Partial<BankPaper> | null;
  question_ids: string[];
  order_source: string;
  created_at: string;
  started_at: string | null;
  submitted_at: string | null;
  updated_at: string;
  status: TestStatus;
  language: 'en' | 'hi';
  responses: Record<string, QuestionResponse>;
  option_order: Record<string, string[] | null>;
  current_index: number;
  config: {
    duration_minutes: number | null;
    feedback_mode: 'exam' | 'learning';
    confidence: 'optional' | 'off' | 'required';
    randomize_options: boolean;
    randomize_questions: boolean;
    usePaperRules: boolean;
    scoring: {
      source: string;
      rules: {
        marks_per_correct: number;
        negative_marks_per_incorrect: number;
        negative_marking_enabled: boolean;
        marks_for_unanswered: number;
      } | null;
      rulesSourceNote: string | null;
      schemeId: string | null;
      schemeLabel: string | null;
      qualifying: unknown | null;
      needsConfiguration: boolean;
    };
    answer_policy: 'verified_preferred' | 'supplied' | 'verified_only';
    unresolved_policy: 'supplied' | 'verified' | 'exclude';
    show_timer: boolean;
    allow_pause: boolean;
    auto_submit_on_expiry: boolean;
    seed: number;
    warnings: string[];
    selection_notes: string[];
    is_authentic_paper: boolean;
  };
  timer: {
    running: boolean;
    remaining_seconds: number | null;
    last_tick_at: string | null;
  };
  elapsed_seconds: number;
  result: TestResult | null;
}

export interface ScoredQuestionRow {
  question_id: string;
  question_number?: number | string | null;
  subject?: string;
  topic?: string | null;
  subtopic?: string | null;
  paper_id?: string | null;
  selected: string[];
  answer?: string[] | null;
  answer_basis?: string | null;
  supplied_answer?: string[] | null;
  verified_answer?: string[] | null;
  disputed?: boolean;
  cancelled?: boolean;
  outcome: AttemptOutcome;
  marks?: number;
  answered: boolean;
  flagged?: boolean;
  confidence?: PracticeConfidence | null;
  time_spent_ms?: number;
  note?: string | null;
  has_explanation?: boolean;
  excluded_for_unresolved?: boolean;
  demonstration?: boolean;
  missing_question?: boolean;
}

export interface TestResult {
  computed_at: string;
  scoring: Record<string, unknown>;
  counts: {
    total: number;
    attempted: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    unscored: number;
    cancelled: number;
    flagged: number;
    lowConfidenceCorrect: number;
    confidentIncorrect: number;
  };
  score: number;
  max_marks: number;
  negative_marks_applied: number;
  accuracy: number | null;
  accuracy_note: string | null;
  per_topic: Array<{
    subject: string;
    topic: string | null;
    total: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    marks: number;
    time_spent_ms: number;
    accuracy: number;
  }>;
  per_question: ScoredQuestionRow[];
  confidence_matrix: Record<string, { correct: number; incorrect: number; unanswered: number; unscored: number; total: number }>;
  unscored: Array<{ question_id: string; reason: string }>;
  unresolved_answers: Array<Record<string, unknown>>;
  warnings: string[];
  auto_submitted?: boolean;
  rules_description?: string | null;
}

export interface PracticeAttempt {
  id: string;
  exam_track: PracticeExamId;
  test_id: string;
  test_kind: TestKind;
  question_id: string;
  paper_id: string | null;
  year: number | string | null;
  subject: string | null;
  topic: string | null;
  subtopic: string | null;
  outcome: AttemptOutcome;
  selected: string[];
  answer: string[] | null;
  answer_basis: string | null;
  supplied_answer: string[] | null;
  verified_answer: string[] | null;
  disputed: boolean;
  key_status: string;
  scoring_basis: string;
  confidence: PracticeConfidence | null;
  flagged: boolean;
  time_spent_ms: number;
  marks: number;
  mode: string | null;
  language: 'en' | 'hi';
  is_first_attempt: boolean;
  created_at: string;
  source: string;
}

export interface PracticeMistake {
  key: string;
  exam_track: PracticeExamId;
  question_id: string;
  type: 'incorrect' | 'skipped' | 'flagged' | 'low_confidence_correct';
  subject: string | null;
  topic: string | null;
  subtopic: string | null;
  paper_id: string | null;
  first_seen_at: string;
  last_seen_at: string;
  occurrences: number;
  repeated: boolean;
  attempts: Array<Record<string, unknown>>;
  test_ids: string[];
  status: 'open' | 'resolved';
  resolved_at?: string | null;
  resolution_note?: string | null;
  detail?: Record<string, unknown>;
  history: Array<Record<string, unknown>>;
  created_at: string;
  updated_at: string;
}

export interface PracticeRevision {
  question_id: string;
  exam_track: PracticeExamId;
  subject: string | null;
  topic: string | null;
  subtopic: string | null;
  paper_id: string | null;
  state: 'new' | 'learning' | 'review' | 'mastered';
  level: number;
  ease: number;
  streak: number;
  lapses: number;
  interval_days: number;
  next_due: string;
  reason: string;
  basis: Record<string, unknown>;
  last_result: Record<string, unknown> | null;
  history: Array<Record<string, unknown>>;
  manual_override: boolean;
  last_override?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  added_by: string;
}

export type MppscSyllabusStatus = 'not_started' | 'in_progress' | 'completed' | 'revised';

export interface MppscSyllabusProgressRow {
  node_id: string;
  status: MppscSyllabusStatus;
  notes?: string;
  priority?: string | null;
  target_date?: string | null;
  in_plan?: boolean;
  updated_at: string;
}

export interface PracticeSettings {
  language: 'en' | 'hi';
  feedbackMode: 'exam' | 'learning';
  defaultScoring: {
    marksPerCorrect: number;
    negativeMarksPerIncorrect: number;
    negativeMarkingEnabled: boolean;
    marksForUnanswered: number;
  };
  showTimer: boolean;
  autoSubmitOnExpiry: boolean;
  allowPause: boolean;
  randomizeOptions: boolean;
  revision: {
    intervals: Record<number, number>;
    hardResetTo: number;
    minIntervalDays: number;
    maxIntervalDays: number;
    uncertainMultiplier: number;
    guessMultiplier: number;
    slowAnswerSeconds: number;
    unansweredIsMiss: boolean;
    scope?: 'weak_only' | 'all';
    examDate?: string | null;
    dailyCap?: number;
  };
  repeatPolicy: {
    preferUnseen: boolean;
    cooldownDays: number;
    unseenRatio: number;
    nearDuplicateThreshold: number;
  };
}

// ---------- Settings & Root Database ----------
export interface Settings {
  targetExamYear: number;
  optional: string;
  theme: ThemeMode;
  density: DensityMode;
  examTrack: ExamTrack;
  dailyTargetMinutes: number;
  autoRevisionSchedule: boolean;
  defaultPaperFilter: string | null;
  practice: PracticeSettings;
}

export interface MupDatabase {
  version: number;
  settings: Settings;
  progress: Record<string, ItemProgress>;
  tasks: Task[];
  revisionLogs: RevisionLog[];
  pyqs: PYQ[];
  prelimsTests: PrelimsTest[];
  mainsTests: MainsTest[];
  focusSessions: FocusSession[];
  forest: ForestStats;
  habits: Habit[];
  habitCompletions: HabitCompletion[];
  lectures: Lecture[];
  currentAffairs: CurrentAffairItem[];
  answers: AnswerEntry[];
}
