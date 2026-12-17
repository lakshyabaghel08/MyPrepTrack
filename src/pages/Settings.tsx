import React, { useState } from 'react';
import { exportUnifiedBackup, importAnyBackupJson, putMppscSyllabusRow } from '../lib/legacyImport';
import { isCloudConfigured } from '../lib/supabase';
import { applyDensity, applyTheme } from '../lib/theme';
import { IDB_STORES } from '../mppsc/constants';
import { idbGetAll, idbWipeAll } from '../mppsc/idb';
import { ensureBuiltinMppscBank } from '../mppsc/importer';
import { usePractice } from '../store/practiceStore';
import { downloadJsonFile } from '../store/db';
import { useStore } from '../store/store';
import type { DensityMode, ExamTrack, MppscSyllabusProgressRow } from '../types';
import { Card, CardHead, Confirm, Field, Modal } from '../ui/components';
import { useToast } from '../ui/toast';

export function Settings() {
  const {
    db,
    authState,
    accountEmail,
    syncStatus,
    updateSettings,
    replaceDb,
    mergeForest,
    appendFocusSessions,
    logout,
    flushSync,
    resetProgressOnly,
    wipeAllData,
    getRepository,
  } = useStore();
  const {
    reloadFromIdb,
    setMppscSyllabusProgressMap,
    mppscSyllabusProgress,
    questionIndex,
    tests,
    attempts,
    mistakes,
    revisions,
  } = usePractice();
  const { push } = useToast();

  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmSyllabusReset, setConfirmSyllabusReset] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const handleBackupImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importAnyBackupJson(text, {
        getCurrentDb: () => db,
        replaceDb,
        mergeForest,
        appendSessions: appendFocusSessions,
        onPracticeReload: reloadFromIdb,
        setMppscSyllabusProgress: setMppscSyllabusProgressMap,
      });
      setImportStatus(res.summary);
      push(res.summary, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportStatus(`Import error: ${msg}`);
      push(msg, 'bad');
    } finally {
      e.target.value = '';
    }
  };

  const downloadUnified = async () => {
    const payload = await exportUnifiedBackup(db);
    downloadJsonFile(payload, `mypreptrack-unified-backup-${new Date().toISOString().slice(0, 10)}.json`);
    push('Unified JSON backup downloaded', 'ok');
  };

  const syncMppscToCloud = async () => {
    const repo = getRepository();
    if (!repo) { push('Sign in to sync to Supabase.', 'info'); return; }
    try {
      await repo.upsertSettings(db.settings);
      await repo.upsertForest(db.forest);
      const sylRows = Object.values(mppscSyllabusProgress);
      if (sylRows.length) await repo.upsertMppscSyllabus(sylRows);
      const [allT, allA, allM, allR] = await Promise.all([
        idbGetAll(IDB_STORES.TESTS),
        idbGetAll(IDB_STORES.ATTEMPTS),
        idbGetAll(IDB_STORES.MISTAKES),
        idbGetAll(IDB_STORES.REVISION),
      ]);
      if (allT.length) await repo.upsertPracticeRecords('practice_tests', (allT as Array<{ id: string; exam_track?: 'mppsc' | 'upsc' }>).map((x) => ({ record_id: x.id, exam: x.exam_track || 'mppsc', payload: x })));
      if (allA.length) await repo.upsertPracticeRecords('practice_attempts', (allA as Array<{ id: string; exam_track?: 'mppsc' | 'upsc' }>).map((x) => ({ record_id: x.id, exam: x.exam_track || 'mppsc', payload: x })));
      if (allM.length) await repo.upsertPracticeRecords('practice_mistakes', (allM as Array<{ key: string; exam_track?: 'mppsc' | 'upsc' }>).map((x) => ({ record_id: x.key, exam: x.exam_track || 'mppsc', payload: x })));
      if (allR.length) await repo.upsertPracticeRecords('practice_revisions', (allR as Array<{ question_id: string; exam_track?: 'mppsc' | 'upsc' }>).map((x) => ({ record_id: x.question_id, exam: x.exam_track || 'mppsc', payload: x })));
      await flushSync();
      push('Synced unified UPSC, MPPSC & Forest state to Supabase', 'ok');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Cloud sync error', 'bad');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings, Sync & Backups</h1>
          <div className="sub">Import backups from MyMPPSC, PREPTRACK, or Witherwood seamlessly</div>
        </div>
      </div>

      <div className="grid cols-2" style={{ marginBottom: 16 }}>
        <Card className="card-pad">
          <CardHead title="Legacy & Unified Backup Import / Export" hint="Zero-loss migration for all 3 apps" />
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p className="small soft">
              Upload your <code>mymppsc-backup-*.json</code>, <code>preptrack-backup-*.json</code>, <code>Witherwood_Backup_*.json</code>, or unified{' '}
              <code>mypreptrack-unified-backup-*.json</code> here. Nothing is overwritten silently.
            </p>
            <Field label="Import Backup JSON">
              <input type="file" accept=".json,application/json" onChange={(e) => void handleBackupImport(e)} />
            </Field>
            {importStatus && (
              <div className="small" style={{ padding: '10px 12px', borderRadius: 9, background: 'var(--ok-soft)', color: 'var(--ok)' }}>
                {importStatus}
              </div>
            )}
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn primary" onClick={() => void downloadUnified()}>
                ⤓ Download Unified Backup
              </button>
              <button
                className="btn"
                onClick={() => void ensureBuiltinMppscBank().then(() => reloadFromIdb()).then(() => push('MPPSC PYQ bank verified', 'ok'))}
              >
                Reload Built-in MPPSC Bank
              </button>
            </div>
            <div className="tiny muted">
              Offline storage: {questionIndex.size} questions · {tests.length} tests · {attempts.length} attempts · {mistakes.length} mistakes · {revisions.length} revisions
            </div>
          </div>
        </Card>

        <Card className="card-pad">
          <CardHead title="Account & Supabase Cloud Sync" />
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!isCloudConfigured ? (
              <div className="small muted">Running in local-only mode (no Supabase env configured).</div>
            ) : authState === 'signed-in' ? (
              <>
                <div className="small">Signed in as <b>{accountEmail}</b></div>
                <div className="tiny muted">
                  Status: {syncStatus.syncing ? 'Syncing…' : syncStatus.pending > 0 ? `${syncStatus.pending} pending` : 'All synced'}
                  {syncStatus.lastError && ` · Error: ${syncStatus.lastError}`}
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn primary" onClick={() => void syncMppscToCloud()}>☁ Push All Unified Data to Cloud</button>
                  <button className="btn" onClick={() => void logout()}>Sign out</button>
                </div>
              </>
            ) : (
              <>
                <div className="small muted">Currently running locally on this device.</div>
                <button className="btn primary" onClick={() => window.location.reload()}>Sign in to Supabase</button>
              </>
            )}
          </div>
        </Card>
      </div>

      <Card className="card-pad" style={{ marginBottom: 16 }}>
        <CardHead title="Preferences & Practice Defaults" />
        <div className="form-grid" style={{ marginTop: 12 }}>
          <Field label="Default Exam Track">
            <select
              className="input"
              value={db.settings.examTrack}
              onChange={(e) => updateSettings({ examTrack: e.target.value as ExamTrack })}
            >
              <option value="combined">Combined (UPSC + MPPSC)</option>
              <option value="mppsc">MPPSC Only</option>
              <option value="upsc">UPSC CSE Only</option>
            </select>
          </Field>
          <Field label="Daily Study Target (minutes)">
            <input
              type="number"
              min={30}
              max={960}
              className="input"
              value={db.settings.dailyTargetMinutes}
              onChange={(e) => updateSettings({ dailyTargetMinutes: Math.max(30, Number(e.target.value) || 480) })}
            />
          </Field>
          <Field label="Theme">
            <select
              className="input"
              value={db.settings.theme}
              onChange={(e) => applyTheme(e.target.value as 'light' | 'dark', updateSettings)}
            >
              <option value="light">Light (Editorial)</option>
              <option value="dark">Dark (Deep Slate)</option>
            </select>
          </Field>
          <Field label="UI Density">
            <select
              className="input"
              value={db.settings.density}
              onChange={(e) => {
                const density = e.target.value as DensityMode;
                updateSettings({ density });
                applyDensity(density);
              }}
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </Field>
          <Field label="Target UPSC Exam Year">
            <select
              className="input"
              value={db.settings.targetExamYear}
              onChange={(e) => updateSettings({ targetExamYear: Number(e.target.value) })}
            >
              <option value={2026}>2026</option>
              <option value={2027}>2027</option>
              <option value={2028}>2028</option>
            </select>
          </Field>
          <Field label="Default Practice Feedback Mode">
            <select
              className="input"
              value={db.settings.practice.feedbackMode}
              onChange={(e) =>
                updateSettings({
                  practice: { ...db.settings.practice, feedbackMode: e.target.value as 'exam' | 'learning' },
                })
              }
            >
              <option value="exam">Exam Simulation</option>
              <option value="learning">Learning Mode (Immediate Answer)</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card className="card-pad" style={{ borderColor: 'var(--bad)' }}>
        <CardHead title="Reset & Wipe" />
        <div className="row wrap" style={{ gap: 10, marginTop: 12 }}>
          <button className="btn warn" onClick={() => setConfirmSyllabusReset(true)}>
            Reset UPSC Syllabus Progress
          </button>
          <button className="btn bad" onClick={() => setConfirmWipe(true)}>
            Wipe All Local & Cloud Data
          </button>
        </div>
      </Card>

      <Confirm
        open={confirmSyllabusReset}
        onClose={() => setConfirmSyllabusReset(false)}
        onConfirm={() => {
          resetProgressOnly();
          push('UPSC syllabus progress reset', 'info');
        }}
        title="Reset UPSC syllabus progress?"
        body="This resets completion, confidence, and R1–R5 states across all UPSC papers, subjects, and subtopics. Your tasks, PYQs, and Focus logs stay intact."
        confirmLabel="Reset syllabus progress"
        tone="warn"
      />

      <Modal
        open={confirmWipe}
        onClose={() => { setConfirmWipe(false); setWipeText(''); }}
        title="Wipe all local & cloud data?"
        footer={
          <>
            <button className="btn ghost" onClick={() => { setConfirmWipe(false); setWipeText(''); }}>Cancel</button>
            <button
              className="btn bad"
              disabled={wipeText !== 'DELETE'}
              onClick={() => {
                setConfirmWipe(false);
                setWipeText('');
                void wipeAllData().then(() => idbWipeAll()).then(() => reloadFromIdb()).then(() => push('All data wiped'));
              }}
            >
              Wipe Everything
            </button>
          </>
        }
      >
        <p className="small soft">
          This clears all UPSC & MPPSC progress, tests, tasks, and forest stats. Make sure you downloaded a unified backup first.
        </p>
        <Field label='Type "DELETE" to confirm'>
          <input className="input" value={wipeText} onChange={(e) => setWipeText(e.target.value)} placeholder="DELETE" />
        </Field>
      </Modal>
    </>
  );
}

export { putMppscSyllabusRow };
export type { MppscSyllabusProgressRow };
