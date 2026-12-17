import type { ForestStats, MupDatabase } from '../types';
import { todayKey } from '../lib/date';
import { normalizeLectureProgress } from '../lib/lectures';
import { migrateProgress } from '../lib/progressState';
import { DEFAULT_PRACTICE_SETTINGS } from '../mppsc/constants';

export const DB_KEY = 'mup.db.v1';
export const DB_VERSION = 3;

export const CACHE_KEY_PREFIXES = [
  'mup.db.',
  'mup.focus-timer.',
  'mup.sessions.',
  'mup.migrated.',
] as const;

export function defaultForest(): ForestStats {
  return {
    livingTrees: 0,
    totalFocusMinutes: 0,
    todayFocusMinutes: 0,
    bestDayMinutes: 0,
    streakDays: 0,
    lastFocusDate: '',
  };
}

function defaultDb(): MupDatabase {
  const theme = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const density = typeof document !== 'undefined' && document.documentElement.dataset.density === 'compact' ? 'compact' : 'comfortable';
  return {
    version: DB_VERSION,
    settings: {
      targetExamYear: 2027,
      optional: 'Geography',
      theme,
      density,
      examTrack: 'combined',
      dailyTargetMinutes: 480,
      autoRevisionSchedule: true,
      defaultPaperFilter: null,
      practice: structuredClone(DEFAULT_PRACTICE_SETTINGS),
    },
    progress: {},
    tasks: [],
    revisionLogs: [],
    pyqs: [],
    prelimsTests: [],
    mainsTests: [],
    focusSessions: [],
    forest: defaultForest(),
    habits: [],
    habitCompletions: [],
    lectures: [],
    currentAffairs: [],
    answers: [],
  };
}

export function newDatabase(): MupDatabase {
  return defaultDb();
}

function sanitizeForest(raw: unknown): ForestStats {
  const def = defaultForest();
  if (!raw || typeof raw !== 'object') return def;
  const f = raw as Record<string, unknown>;
  return {
    livingTrees: Math.max(0, Number(f.livingTrees) || 0),
    totalFocusMinutes: Math.max(0, Number(f.totalFocusMinutes ?? f.totalMinutes) || 0),
    todayFocusMinutes: Math.max(0, Number(f.todayFocusMinutes) || 0),
    bestDayMinutes: Math.max(0, Number(f.bestDayMinutes) || 0),
    streakDays: Math.max(0, Number(f.streakDays ?? f.streak) || 0),
    lastFocusDate: typeof f.lastFocusDate === 'string' ? f.lastFocusDate : '',
  };
}

export function migrate(raw: unknown): MupDatabase {
  const def = defaultDb();
  if (!raw || typeof raw !== 'object') return def;
  const db = raw as Partial<MupDatabase>;
  const rawSettings = (db.settings ?? {}) as Partial<MupDatabase['settings']>;
  const rawPractice = (rawSettings.practice ?? {}) as Partial<MupDatabase['settings']['practice']>;
  return {
    ...def,
    ...db,
    settings: {
      ...def.settings,
      ...rawSettings,
      examTrack: rawSettings.examTrack === 'upsc' || rawSettings.examTrack === 'mppsc' ? rawSettings.examTrack : 'combined',
      density: rawSettings.density === 'compact' ? 'compact' : 'comfortable',
      practice: {
        ...def.settings.practice,
        ...rawPractice,
        defaultScoring: { ...def.settings.practice.defaultScoring, ...(rawPractice.defaultScoring ?? {}) },
        revision: { ...def.settings.practice.revision, ...(rawPractice.revision ?? {}) },
        repeatPolicy: { ...def.settings.practice.repeatPolicy, ...(rawPractice.repeatPolicy ?? {}) },
      },
    },
    progress: migrateProgress(db.progress ?? {}),
    tasks: db.tasks ?? [],
    revisionLogs: db.revisionLogs ?? [],
    pyqs: db.pyqs ?? [],
    prelimsTests: db.prelimsTests ?? [],
    mainsTests: db.mainsTests ?? [],
    focusSessions: db.focusSessions ?? [],
    forest: sanitizeForest(db.forest),
    habits: db.habits ?? [],
    habitCompletions: db.habitCompletions ?? [],
    lectures: (db.lectures ?? []).map((lecture) => normalizeLectureProgress(lecture)),
    currentAffairs: db.currentAffairs ?? [],
    answers: db.answers ?? [],
    version: DB_VERSION,
  };
}

export function loadDb(): MupDatabase {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return newDatabase();
    return migrate(JSON.parse(raw));
  } catch {
    return newDatabase();
  }
}

let saveTimer: number | undefined;

function writeDb(db: MupDatabase) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch (e) {
    console.error('Failed to persist database', e);
  }
}

export function saveDb(db: MupDatabase) {
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    writeDb(db);
  }, 150);
}

export function saveDbNow(db: MupDatabase) {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  writeDb(db);
}

export function exportDb(db: MupDatabase): string {
  return JSON.stringify({ ...db, exportedAt: new Date().toISOString(), app: 'PREPTRACK' }, null, 2);
}

export function downloadJsonFile(data: unknown, filename: string) {
  const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function downloadBackup(db: MupDatabase) {
  downloadJsonFile(exportDb(db), `mypreptrack-backup-${todayKey()}.json`);
}
